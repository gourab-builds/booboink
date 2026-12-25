"""Optional LAN-only HTTPS launcher. Uses the original threaded server.
It does not install or trust certificates, or transmit any motion data."""
from pathlib import Path
from functools import partial
import argparse
import ipaddress
import os
import ssl
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from serve import Fresh, Server, lan_address

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default=None, help="LAN IP address (default: primary local interface)")
    parser.add_argument("--port", type=int, default=8443)
    parser.add_argument("--cert", type=Path, help="Existing trusted HTTPS certificate")
    parser.add_argument("--key", type=Path, help="Matching private key")
    args = parser.parse_args()
    host = args.host or lan_address()
    address = ipaddress.ip_address(host)
    if address.version != 4 or not (address.is_private or address.is_link_local or address.is_loopback):
        parser.error("Bind only to a private IPv4 address or localhost.")
    if bool(args.cert) != bool(args.key):
        parser.error("--cert and --key must be supplied together.")
    if args.cert:
        cert, key = args.cert, args.key
    else:
        out = ROOT / "out"
        out.mkdir(exist_ok=True)
        cert, key = out / f"phone-{host}.pem", out / f"phone-{host}.key"
        if not cert.exists() or not key.exists():
            subprocess.run([
                "openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "365",
                "-subj", f"/CN={host}", "-addext", f"subjectAltName=IP:{host}",
                "-addext", "basicConstraints=critical,CA:FALSE",
                "-addext", "extendedKeyUsage=serverAuth",
                "-keyout", str(key), "-out", str(cert),
            ], check=True, capture_output=True)
            os.chmod(key, 0o600)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    context.load_cert_chain(str(cert), str(key))
    server = Server((host, args.port), partial(Fresh, directory=str(ROOT / "site")), context)
    print(f"Phone URL: https://{host}:{args.port}/?debug", flush=True)
    print("On the phone, use a properly trusted HTTPS connection. No certificates are installed automatically.", flush=True)
    print("Press Ctrl+C to stop this temporary LAN server.", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()

if __name__ == "__main__":
    main()
