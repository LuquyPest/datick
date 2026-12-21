// The example of each route of the « Documentation API » page, in four languages, ready to paste.
// Built from the OpenAPI description; the integration suite runs every one of them
// (tests/integration/examples.js) and checks the request that reaches the server.
export const LANGS = [
  { id: 'curl', label: 'cURL' },
  { id: 'python', label: 'Python' },
  { id: 'js', label: 'JavaScript' },
  { id: 'powershell', label: 'PowerShell' },
];

// What an example calls: { method, url, body, file } (file: the answer is a file, not JSON)
export function exampleRequest({ base, path, method, op }) {
  const params = op.parameters || [];
  const filled = path.replace(/\{(\w+)\}/g, (_, n) => (n === 'id' ? '42' : '3'));
  // Only the filters whose value means something without knowing the space: « cursor=1 » is refused
  const query = params.filter(p => p.in === 'query' && (p.schema?.enum || p.name === 'limit')).map(p => `${p.name}=${p.schema?.enum?.[0] || '50'}`);
  return {
    method: method.toUpperCase(),
    url: `${base}${filled}${query.length ? `?${query.join('&')}` : ''}`,
    body: op.requestBody?.content?.['application/json']?.example,
    file: typeof op.responses?.[200]?.content?.['application/json']?.example === 'string',
  };
}

const py = (v, pad = '') => {
  const inner = `${pad}    `;
  if (v === null) return 'None';
  if (typeof v === 'boolean') return v ? 'True' : 'False';
  if (Array.isArray(v)) return `[${v.map(x => py(x, inner)).join(', ')}]`;
  if (typeof v === 'object') return `{\n${Object.entries(v).map(([k, x]) => `${inner}${JSON.stringify(k)}: ${py(x, inner)},\n`).join('')}${pad}}`;
  return JSON.stringify(v); // a JSON string is also a Python string
};

const BUILD = {
  curl: ({ method, url, body, file }) => [
    `curl${method === 'GET' ? '' : ` -X ${method}`} "${url}"`,
    '-H "Authorization: Bearer $DATICK_KEY"',
    ...(file ? ['-o file.bin'] : []),
    // Between single quotes, an apostrophe is written '\''
    ...(body ? ['-H "Content-Type: application/json"', `-d '${JSON.stringify(body).replace(/'/g, "'\\''")}'`] : []),
  ].join(' \\\n  '),

  python: ({ method, url, body, file }) => `import json, os, urllib.request

request = urllib.request.Request(
    "${url}",
    method="${method}",
    headers={"Authorization": "Bearer " + os.environ["DATICK_KEY"]${body ? ', "Content-Type": "application/json"' : ''}},${body ? `
    data=json.dumps(${py(body, '    ')}).encode(),` : ''}
)
with urllib.request.urlopen(request) as response:
${file ? `    with open("file.bin", "wb") as out:
        out.write(response.read())` : '    print(json.load(response))'}`,

  js: ({ method, url, body, file }) => `${file ? "import { writeFile } from 'node:fs/promises';\n\n" : ''}const response = await fetch('${url}', {
  method: '${method}',
  headers: { Authorization: \`Bearer \${process.env.DATICK_KEY}\`${body ? ", 'Content-Type': 'application/json'" : ''} },${body ? `
  body: JSON.stringify(${JSON.stringify(body, null, 2).replace(/\n/g, '\n  ')}),` : ''}
});
if (!response.ok) throw new Error(\`\${response.status} \${await response.text()}\`);
${file ? "await writeFile('file.bin', Buffer.from(await response.arrayBuffer()));" : 'console.log(await response.json());'}`,

  powershell: ({ method, url, body, file }) => `${body ? `$body = @'
${JSON.stringify(body, null, 2)}
'@
` : ''}${[
    `Invoke-RestMethod -Method ${method[0]}${method.slice(1).toLowerCase()} -Uri "${url}"`,
    '-Headers @{ Authorization = "Bearer $env:DATICK_KEY" }',
    // As bytes: Windows PowerShell 5.1 would lose the accents of a string
    ...(body ? ["-ContentType 'application/json; charset=utf-8'", '-Body ([Text.Encoding]::UTF8.GetBytes($body))'] : []),
    ...(file ? ['-OutFile file.bin'] : []),
  ].join(' `\n  ')}`,
};

export const snippet = (lang, request) => BUILD[lang](request);
