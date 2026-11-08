#!/bin/sh
set -eu

KEY="/cert/${RootKey}.key"
PEM="/cert/${RootCA}.pem"
CER="/cert/${RootCA}.cer"

# Cert without key is useless -> remove
if [ ! -f "$KEY" ] && { [ -f "$PEM" ] || [ -f "$CER" ]; }; then
    echo "Root CA cert exists but key does not, removing cert..."
    rm -f "$PEM" "$CER"
fi

if [ ! -f "$KEY" ]; then
    echo "Generating Root CA key..."
    openssl ecparam -name secp384r1 -genkey -noout -out "$KEY"
    chmod 600 "$KEY"
else
    echo "Root key already exists, skipping generation."
fi

if [ ! -f "$PEM" ]; then
    echo "Generating Root CA cert..."
    openssl req -x509 -new -sha384 -nodes -key "$KEY" -days 3650 -out "$PEM" \
        -subj "/O=Paneo/CN=Paneo Root Certificate Authority" \
        -addext "basicConstraints=critical,CA:TRUE" \
        -addext "keyUsage=critical,keyCertSign,cRLSign" \
        -addext "subjectKeyIdentifier=hash"
else
    echo "Root cert already exists, skipping generation."
fi

if [ ! -f "$CER" ]; then
    echo "Converting PEM to CER (DER)..."
    openssl x509 -in "$PEM" -outform der -out "$CER"
fi

echo "Finished"