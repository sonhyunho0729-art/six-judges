"""테스트용 서버. 브라우저 여러 개가 동시에 붙어도 거부하지 않도록 대기열을 늘렸다."""
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ThreadingHTTPServer.request_queue_size = 128
root = Path(__file__).resolve().parent.parent
ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1]) if len(sys.argv) > 1 else 8765), partial(SimpleHTTPRequestHandler, directory=str(root))).serve_forever()