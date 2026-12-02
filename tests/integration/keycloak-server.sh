#!/usr/bin/env bash
# Starts a throwaway Keycloak for the end-to-end tests of the organisation providers (v11): a realm
# « datick » with an OpenID Connect client and a SAML client, a user in the group « helpdesk »,
# served in https with its own CA (the harness trusts it through NODE_EXTRA_CA_CERTS).
#   keycloak-server.sh <container name> <https port> <dir>
# Writes <dir>/kc.env: KEYCLOAK_TEST_URL, KEYCLOAK_TEST_SECRET, KEYCLOAK_TEST_PASSWORD (drawn at each run).
set -euo pipefail
NAME="$1"; PORT="$2"; DIR="$3"
mkdir -p "$DIR/certs" "$DIR/import"
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj "/CN=Datick Keycloak test CA" -keyout "$DIR/ca.key" -out "$DIR/ca.crt" 2>/dev/null
openssl req -newkey rsa:2048 -nodes -subj "/CN=localhost" -keyout "$DIR/certs/server.key" -out "$DIR/server.csr" 2>/dev/null
printf 'subjectAltName=DNS:localhost,IP:127.0.0.1\nextendedKeyUsage=serverAuth\n' > "$DIR/ext.cnf"
openssl x509 -req -in "$DIR/server.csr" -CA "$DIR/ca.crt" -CAkey "$DIR/ca.key" -CAcreateserial -days 2 -extfile "$DIR/ext.cnf" -out "$DIR/certs/server.crt" 2>/dev/null
rm -f "$DIR/ca.key" "$DIR/server.csr" "$DIR/ca.srl" "$DIR/ext.cnf"
chmod 644 "$DIR"/certs/* "$DIR/ca.crt"
SECRET="$(openssl rand -hex 16)"; PASSWORD="$(openssl rand -hex 12)"
SP="https://ticket.example.com/api/auth/sso"
cat > "$DIR/import/datick-realm.json" <<JSON
{ "realm": "datick", "enabled": true, "sslRequired": "none",
  "groups": [{ "name": "helpdesk" }],
  "users": [{ "username": "kc.user", "email": "kc.user@client-k.example", "emailVerified": true, "enabled": true, "firstName": "Kim", "lastName": "Cloak",
    "credentials": [{ "type": "password", "value": "$PASSWORD", "temporary": false }], "groups": ["/helpdesk"] }],
  "clients": [
    { "clientId": "datick-oidc", "enabled": true, "protocol": "openid-connect", "publicClient": false, "secret": "$SECRET",
      "redirectUris": ["https://ticket.example.com/*"], "standardFlowEnabled": true, "directAccessGrantsEnabled": false,
      "protocolMappers": [{ "name": "groups", "protocol": "openid-connect", "protocolMapper": "oidc-group-membership-mapper",
        "config": { "claim.name": "groups", "full.path": "false", "id.token.claim": "true", "access.token.claim": "true", "userinfo.token.claim": "true" } }] },
    { "clientId": "$SP/kcsaml/metadata", "enabled": true, "protocol": "saml", "redirectUris": ["https://ticket.example.com/*"],
      "attributes": { "saml.assertion.signature": "true", "saml.server.signature": "true", "saml.client.signature": "false", "saml.force.post.binding": "true",
        "saml_name_id_format": "email", "saml_force_name_id_format": "true", "saml.signature.algorithm": "RSA_SHA256", "saml.authnstatement": "true",
        "saml_assertion_consumer_url_post": "$SP/kcsaml/acs" },
      "protocolMappers": [
        { "name": "email", "protocol": "saml", "protocolMapper": "saml-user-property-mapper", "config": { "user.attribute": "email", "attribute.name": "email", "attribute.nameformat": "Basic" } },
        { "name": "groups", "protocol": "saml", "protocolMapper": "saml-group-membership-mapper", "config": { "attribute.name": "groups", "full.path": "false", "single": "false", "attribute.nameformat": "Basic" } }] }
  ] }
JSON
chmod 644 "$DIR/import/datick-realm.json"
docker run -d --rm --name "$NAME" -p "127.0.0.1:$PORT:8443" -v "$DIR/certs:/opt/keycloak/conf/certs:ro" -v "$DIR/import:/opt/keycloak/data/import:ro" \
  -e KC_BOOTSTRAP_ADMIN_USERNAME=admin -e KC_BOOTSTRAP_ADMIN_PASSWORD="$(openssl rand -hex 12)" quay.io/keycloak/keycloak:26.3.0 \
  start-dev --import-realm --https-certificate-file=/opt/keycloak/conf/certs/server.crt --https-certificate-key-file=/opt/keycloak/conf/certs/server.key \
  --https-port=8443 --http-enabled=false --hostname="https://localhost:$PORT" >/dev/null
for _ in $(seq 1 90); do
  if curl -sf --cacert "$DIR/ca.crt" "https://localhost:$PORT/realms/datick/.well-known/openid-configuration" >/dev/null 2>&1; then
    printf 'KEYCLOAK_TEST_URL=https://localhost:%s\nKEYCLOAK_TEST_SECRET=%s\nKEYCLOAK_TEST_PASSWORD=%s\n' "$PORT" "$SECRET" "$PASSWORD" > "$DIR/kc.env"
    exit 0
  fi
  sleep 2
done
echo "Keycloak n'a pas démarré" >&2; docker logs "$NAME" 2>&1 | tail -20 >&2; exit 1
