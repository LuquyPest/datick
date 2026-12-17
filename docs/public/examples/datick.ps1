<#
Datick API v3 from PowerShell: open a ticket, add an internal note, list the open tickets.
Written for Windows PowerShell 5.1 and PowerShell 7, nothing to install.

  $env:DATICK_URL = 'https://tickets.example.com'
  $env:DATICK_KEY = 'tb_...'          # permissions: create_tickets, reply_tickets, read_tickets
  .\datick.ps1 open client@example.com 'Order 1287' 'It has not arrived.' order-1287
  .\datick.ps1 note 42 'The carrier confirms a delivery tomorrow.'
  .\datick.ps1 list | Export-Csv tickets.csv -NoTypeInformation -Encoding UTF8

The last argument of "open" is the Idempotency-Key: the same key within 24 hours gives back the
same ticket instead of a second one. Without it, a new one is drawn at each run.
#>
param(
  [Parameter(Mandatory = $true, Position = 0)][ValidateSet('open', 'note', 'list')][string]$Command,
  [Parameter(Position = 1, ValueFromRemainingArguments = $true)][string[]]$Rest = @()
)
$ErrorActionPreference = 'Stop'
if (-not $env:DATICK_URL -or -not $env:DATICK_KEY) { throw 'set DATICK_URL and DATICK_KEY' }
$Api = $env:DATICK_URL.TrimEnd('/') + '/api/v3'
# Windows PowerShell 5.1 may still start with TLS 1.0
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

function Invoke-Datick {
  param([string]$Method, [string]$Path, $Body, [string]$IdempotencyKey, [int]$Attempts = 5)
  $request = @{ Method = $Method; Uri = $Api + $Path; Headers = @{ Authorization = "Bearer $env:DATICK_KEY" }; TimeoutSec = 30 }
  if ($IdempotencyKey) { $request.Headers['Idempotency-Key'] = $IdempotencyKey }
  if ($null -ne $Body) {
    $request.ContentType = 'application/json; charset=utf-8'
    # Sent as bytes: 5.1 would encode a string in ISO-8859-1 and lose the accents
    $request.Body = [Text.Encoding]::UTF8.GetBytes((ConvertTo-Json $Body -Depth 10 -Compress))
  }
  # After a network error or a 5xx, nobody knows whether the write was done: it is sent again only
  # when that cannot do it twice. A 429 was refused before doing anything.
  $repeatable = $Method -eq 'Get' -or $IdempotencyKey
  for ($attempt = 1; ; $attempt++) {
    try { return Invoke-RestMethod @request }
    catch {
      $failure = $_
      $response = $null
      if ($failure.Exception.PSObject.Properties['Response']) { $response = $failure.Exception.Response }
      $status = 0
      if ($response) { $status = [int]$response.StatusCode }
      $retry = $status -eq 429 -or ($repeatable -and (0, 502, 503, 504) -contains $status)
      if (-not $retry -or $attempt -ge $Attempts) {
        $message = $failure.Exception.Message
        if ($failure.ErrorDetails -and $failure.ErrorDetails.Message) {
          $message = $failure.ErrorDetails.Message
          try { $message = (ConvertFrom-Json $message).error } catch { Write-Verbose 'not JSON: a proxy answered' }
        }
        throw "Datick answered ${status}: $message"
      }
      $wait = [Math]::Pow(2, $attempt - 1)
      $after = $null
      if ($response) {
        # 5.1: WebHeaderCollection; 7: HttpResponseHeaders
        if ($response.Headers -is [Net.WebHeaderCollection]) { $after = $response.Headers['Retry-After'] }
        elseif ($response.Headers.RetryAfter) { $after = "$($response.Headers.RetryAfter)" }
      }
      if ($after -match '^\d+$') { $wait = [int]$after }
      Start-Sleep -Seconds $wait
    }
  }
}

switch ($Command) {
  'open' {
    if ($Rest.Count -lt 3 -or $Rest.Count -gt 4) { throw 'usage: datick.ps1 open EMAIL SUBJECT MESSAGE [IDEMPOTENCY_KEY]' }
    $key = [Guid]::NewGuid().ToString()
    if ($Rest.Count -eq 4) { $key = $Rest[3] }
    $ticket = Invoke-Datick Post '/tickets' @{ requester = @{ email = $Rest[0] }; subject = $Rest[1]; message = $Rest[2] } $key
    $ticket.id
  }
  'note' {
    if ($Rest.Count -ne 2) { throw 'usage: datick.ps1 note TICKET MESSAGE' }
    (Invoke-Datick Post "/tickets/$([int]$Rest[0])/notes" @{ message = $Rest[1] }).note_id
  }
  'list' {
    $cursor = ''
    do {
      $path = '/tickets?status=open&limit=100'
      if ($cursor) { $path += "&cursor=$cursor" }
      $page = Invoke-Datick Get $path
      # Objects, not text: ready for Export-Csv, Where-Object, Sort-Object
      $page.data | ForEach-Object { [pscustomobject]@{ id = $_.id; priority = $_.priority; requester = $_.owner.tag; subject = $_.subject } }
      $cursor = $page.next_cursor
    } while ($cursor)
  }
}
