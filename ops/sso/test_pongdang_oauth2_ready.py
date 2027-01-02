import socket
import subprocess
import tempfile
import unittest
from pathlib import Path


class OAuth2ReadinessTest(unittest.TestCase):
    def test_only_local_readiness_200_is_healthy(self):
        with tempfile.TemporaryDirectory() as tmp, socket.socket() as server:
            server.bind(("127.0.0.1", 0))
            server.listen()
            server.settimeout(4)
            probe = Path(tmp) / "probe"
            subprocess.run([
                "cc", "-static", "-Os", "-Wall", "-Wextra", "-Werror",
                f"-DHEALTH_PORT={server.getsockname()[1]}",
                Path(__file__).with_name("pongdang-oauth2-ready.c"), "-o", probe,
            ], check=True)
            for status, expected in [
                (b"HTTP/1.1 200 OK\r\n\r\n", 0),
                (b"HTTP/1.0 200 OK\r\n\r\n", 0),
                (b"HTTP/1.1 302 Found\r\n\r\n", 1),
                (b"HTTP/1.1 503 Unavailable\r\n\r\n", 1),
                (b"HTTP/1.1 2000 Bad\r\n\r\n", 1),
                (b"HTTP/1.1 20", 1),
                (b"", 1),
            ]:
                with self.subTest(status=status), subprocess.Popen([probe]) as process:
                    with server.accept()[0] as client:
                        client.settimeout(3)
                        with client.makefile("rb") as stream:
                            self.assertEqual(stream.readline(), b"GET /ready HTTP/1.0\r\n")
                            self.assertEqual(stream.readline(), b"Host: localhost\r\n")
                            self.assertEqual(stream.readline(), b"Connection: close\r\n")
                            self.assertEqual(stream.readline(), b"\r\n")
                        client.sendall(status)
                    self.assertEqual(process.wait(timeout=3), expected)
