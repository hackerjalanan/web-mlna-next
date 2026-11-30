import sys
from http.server import ThreadingHTTPServer
sys.path.insert(0, "api")
from media import handler
print("Backend jalan di port 8000", flush=True)
ThreadingHTTPServer(("127.0.0.1", 8000), handler).serve_forever()
