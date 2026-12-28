#!/usr/bin/env python3
"""Serve the sim for testing, with caching switched off.

python3 -m http.server sends no caching headers, so Safari (above all on an
iPhone or iPad) keeps running JavaScript it already has, even after a pull.
This server tells the browser to fetch every file again on each load.

    python3 serve.py                 # http://127.0.0.1:8081/ on this Mac only
    python3 serve.py 8081 0.0.0.0    # also reachable from a phone on the same Wi-Fi

Stop it with Ctrl+C.
"""
import functools
import http.server
import os
import sys


class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, must-revalidate')
        self.send_header('Expires', '0')
        super().end_headers()


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8081
    bind = sys.argv[2] if len(sys.argv) > 2 else '127.0.0.1'
    root = os.path.dirname(os.path.abspath(__file__))
    handler = functools.partial(NoCache, directory=root)
    # The sim asks for some 70 files at once; the usual queue of 5 drops some.
    http.server.ThreadingHTTPServer.request_queue_size = 128
    server = http.server.ThreadingHTTPServer((bind, port), handler)
    print(f'Serving {root} at http://{bind}:{port}/ with caching off. Ctrl+C stops it.')
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
