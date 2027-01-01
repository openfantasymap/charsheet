#!/bin/sh
set -e

# Runtime config for the SPA. Only AOTM_* variables are published: everything in
# /assets/env.json is public, so never put secrets in these.
json_str() { printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g'; }
{
  printf '{'
  sep=''
  emit() { [ -n "$2" ] && printf '%s"%s": "%s"' "$sep" "$1" "$(json_str "$2")" && sep=','; return 0; }
  emit apiUrl "$AOTM_API_URL"
  emit archivesUrl "$AOTM_ARCHIVES_URL"
  emit publicUrl "$AOTM_PUBLIC_URL"
  emit grapesLicenseKey "$AOTM_GRAPES_LICENSE_KEY"
  # D&D Beyond characters through Beyond20 (src/app/ddb); "off" turns them off.
  emit beyond20 "$AOTM_BEYOND20"
  # Easy reading (reading support for dyslexia, src/app/reading); "off" hides it.
  emit readingMode "$AOTM_READING_MODE"
  # The shipyard's presets service; "off" asks only the API.
  emit shipyardPresetsUrl "$AOTM_SHIPYARD_PRESETS_URL"
  # Handout files go straight to the API's origin (Netlify's /api proxy cuts bodies at ~10 MB); "proxy": through apiUrl, 9 MB.
  emit filesApiUrl "$AOTM_FILES_API_URL"
  if [ -n "$AOTM_AUTH_ISSUER$AOTM_AUTH_CLIENT_ID$AOTM_AUTH_DISABLED" ]; then
    printf '%s"auth": {' "$sep"; sep=''
    emit issuer "$AOTM_AUTH_ISSUER"; emit clientId "$AOTM_AUTH_CLIENT_ID"
    # Test stacks only: no login (the API must also run with AOTM_AUTH_DISABLED=1).
    [ "$AOTM_AUTH_DISABLED" = "1" ] && printf '%s"disabled": true' "$sep" && sep=','
    printf '}'; sep=','
  fi
  if [ -n "$AOTM_TABULA_URL" ]; then
    printf '%s"tabula": {' "$sep"; sep=''
    emit url "$AOTM_TABULA_URL"
    printf '}'; sep=','
  fi
  # The scribe (live transcripts); "off" hides the master's Scribe panel.
  if [ -n "$AOTM_SCRIBE_URL" ]; then
    printf '%s"scribe": {' "$sep"; sep=''
    emit url "$AOTM_SCRIBE_URL"
    printf '}'; sep=','
  fi
  # gm-central (the GM's workshop and library); "off" hides them.
  if [ -n "$AOTM_GMC_URL" ]; then
    printf '%s"gmCentral": {' "$sep"; sep=''
    emit url "$AOTM_GMC_URL"
    printf '}'; sep=','
  fi
  # The handout maker (its own web tool; default https://handouts.ofthemultiverse.org/): "off" hides its button.
  if [ -n "$AOTM_HANDOUT_MAKER_URL" ]; then
    printf '%s"handoutMaker": {' "$sep"; sep=''
    emit url "$AOTM_HANDOUT_MAKER_URL"
    printf '}'; sep=','
  fi
  if [ -n "$AOTM_MQTT_HOST" ]; then
    printf '%s"mqtt": {' "$sep"; sep=''
    emit hostname "$AOTM_MQTT_HOST"; emit path "${AOTM_MQTT_PATH:-/mqtt}"
    emit protocol "${AOTM_MQTT_PROTOCOL:-wss}"; emit topicRoot "${AOTM_MQTT_TOPIC_ROOT:-aotm}"
    printf '%s"port": %d}' "$sep" "${AOTM_MQTT_PORT:-443}"; sep=','
  fi
  printf '}\n'
} > /usr/share/nginx/html/assets/env.json

# Optional same-origin proxies (like Netlify's _redirects).
mkdir -p /etc/nginx/extra-conf.d
: > /etc/nginx/extra-conf.d/proxy.conf
if [ -n "$AOTM_API_UPSTREAM" ]; then
  cat >> /etc/nginx/extra-conf.d/proxy.conf <<CONF
location /api/ { proxy_pass ${AOTM_API_UPSTREAM%/}/api/; proxy_set_header Host \$proxy_host; proxy_set_header X-Forwarded-Proto \$scheme; }
CONF
fi
if [ -n "$AOTM_ARCHIVES_UPSTREAM" ]; then
  cat >> /etc/nginx/extra-conf.d/proxy.conf <<CONF
location /archives/ { proxy_pass ${AOTM_ARCHIVES_UPSTREAM%/}/; proxy_set_header Host \$proxy_host; }
CONF
fi

exec nginx -g "daemon off;"
