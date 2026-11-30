
import sys
from pathlib import Path
from http.server import ThreadingHTTPServer


# =========================================================
# PROJECT PATH
# =========================================================

BASE_DIR = Path(__file__).resolve().parent
API_DIR = BASE_DIR / "api"

if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))


# =========================================================
# IMPORT BACKEND HANDLER
# =========================================================

try:
    from media import handler

except ImportError as error:
    print("GAGAL MEMUAT BACKEND:", repr(error), flush=True)
    raise


# =========================================================
# SERVER CONFIGURATION
# =========================================================

HOST = "127.0.0.1"
PORT = 8000


# =========================================================
# START SERVER
# =========================================================

def main():

    server = ThreadingHTTPServer(
        (HOST, PORT),
        handler,
    )

    print(
        f"Backend Python berjalan di http://{HOST}:{PORT}",
        flush=True,
    )

    print(
        "Endpoint: POST /api/media",
        flush=True,
    )

    print(
        "Endpoint: GET /api/media",
        flush=True,
    )

    try:
        server.serve_forever()

    except KeyboardInterrupt:
        print("\nServer dihentikan.", flush=True)

    finally:
        server.server_close()


if __name__ == "__main__":
    main()
