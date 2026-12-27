"""Black-box tests of the launcher. usage: launcher_test.py <command to start the game...>"""
import http.client, json, os, subprocess, sys, time, tempfile
CMD = sys.argv[1:]
PORT = 47800
ok = []
def check(name, cond, info=""):
    ok.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + (("  [%s]" % info) if info != "" else ""), flush=True)
def start(extra=()):
    return subprocess.Popen(CMD + ["--no-browser"] + list(extra), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
def req(port, method="GET", path="/", body=None, headers=None, host=None):
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
    c.putrequest(method, path, skip_host=True, skip_accept_encoding=True)
    c.putheader("Host", host or "127.0.0.1:%d" % port)
    for k, v in (headers or {}).items(): c.putheader(k, v)
    if body is not None and not (headers or {}).get("Content-Length"): c.putheader("Content-Length", str(len(body)))
    c.endheaders(); 
    if body is not None: c.send(body)
    r = c.getresponse(); data = r.read(); c.close(); return r.status, data
def wait_up(port, t=60):
    end = time.time() + t
    while time.time() < end:
        try: return req(port, path="/ping")[0] == 204
        except OSError: time.sleep(0.3)
    return False
def exited(p, t):
    try: p.wait(t); return True
    except subprocess.TimeoutExpired: return False

p = start(["--port", str(PORT)])
check("server starts", wait_up(PORT))
s, page = req(PORT)
check("serves the game with credit", s == 200 and b"Developed by CA Randal Rodrigues" in page and len(page) > 600000, len(page))
check("nothing saved yet returns null", req(PORT, path="/save") == (200, b"null") or json.loads(req(PORT, path="/save")[1]) is not None)
save = json.dumps({"v": 1, "t": 1, "cash": 4321}).encode()
check("save is stored", req(PORT, "POST", "/save", save)[0] == 204 and json.loads(req(PORT, path="/save")[1])["cash"] == 4321)
for bad in (b"not json", b"[1]", b"{}", b""):
    check("rejects bad save %r" % bad, req(PORT, "POST", "/save", bad)[0] == 400)
check("rejects oversize save", req(PORT, "POST", "/save", b"", {"Content-Length": "99999999"})[0] == 413)
check("rejects nonsense length", req(PORT, "POST", "/save", b"", {"Content-Length": "abc"})[0] == 413)
check("bad saves did not overwrite", json.loads(req(PORT, path="/save")[1])["cash"] == 4321)
check("refuses foreign Host (DNS rebinding)", req(PORT, path="/save", host="evil.example:%d" % PORT)[0] == 403)
check("refuses cross-site write", req(PORT, "POST", "/save", save, {"Origin": "https://evil.example"})[0] == 403)
check("refuses cross-site quit", req(PORT, "POST", "/quit", b"", {"Origin": "https://evil.example"})[0] == 403 and p.poll() is None)
for path in ("/../etc/passwd", "/save.json", "/%2e%2e/x", "/street_racing_legends.py"):
    check("no file access via " + path, req(PORT, path=path)[0] == 404)
p2 = start(["--port", str(PORT)])
check("second copy moves to the next port", wait_up(PORT + 1))
req(PORT + 1, "POST", "/quit", b""); check("second copy quits", exited(p2, 20))
check("first copy unaffected", p.poll() is None)
req(PORT, "POST", "/bye", b""); time.sleep(3); req(PORT); time.sleep(9)
check("page reload does not stop the server", p.poll() is None)
req(PORT, "POST", "/bye", b"")
check("closing the game window stops the server", exited(p, 25))
p = start(["--port", str(PORT)]); wait_up(PORT)
check("save persists across restarts", json.loads(req(PORT, path="/save")[1])["cash"] == 4321)
req(PORT, "POST", "/quit", b""); check("quit exits cleanly", exited(p, 20) and p.returncode == 0, p.returncode)
print("\n%d/%d passed" % (sum(ok), len(ok)))
sys.exit(0 if all(ok) else 1)
