#!/usr/bin/env python3
# dumb little static server so fetch() stops complaining about file://
# python -m http.server works too but it caches stuff and i kept getting
# the old json back after editing it

import sys
import http.server
import socketserver

PORT = 8000

if len(sys.argv) > 1:
    PORT = int(sys.argv[1])


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        http.server.SimpleHTTPRequestHandler.end_headers(self)

    def log_message(self, fmt, *args):
        # default logging is too noisy, only care about errors
        if args and str(args[1]).startswith('2'):
            return
        http.server.SimpleHTTPRequestHandler.log_message(self, fmt, *args)


socketserver.TCPServer.allow_reuse_address = True

with socketserver.TCPServer(("", PORT), NoCacheHandler) as httpd:
    print("serving on http://localhost:%d" % PORT)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nbye")
        httpd.shutdown()
