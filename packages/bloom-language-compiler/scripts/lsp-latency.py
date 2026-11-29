#!/usr/bin/env python3
"""The language server's latency on one file of a package, as an editor sees it.

    python3 scripts/lsp-latency.py <bloom binary> <package dir> <file relative to it>

Starts `bloom lsp` in the package, opens the file and times: its first diagnostics, a hover (ten,
median and worst), an edit's diagnostics, a completion, and the references and rename of its
first public item (across the package's files). On ContentSkeleton.bloom (release, 2026-11-29):
`FeedSkeleton`'s references, 16 in 12 files, 430 ms cold (the files analysed in parallel);
its rename 300 ms. Measured on Mention's PostItem.bloom
(release, 2026-11-29): open 634 ms, hover 0.2 ms, edit 161 ms, completion 232 ms.
"""
import json, subprocess, sys, time, os
binary, root, rel = sys.argv[1], sys.argv[2], sys.argv[3]
path = os.path.join(root, rel); uri = "file://" + path
text = open(path).read()
p = subprocess.Popen([binary, "lsp"], cwd=root, stdin=subprocess.PIPE, stdout=subprocess.PIPE)
def send(msg):
    body = json.dumps(msg).encode()
    p.stdin.write(b"Content-Length: %d\r\n\r\n" % len(body) + body); p.stdin.flush()
def read():
    headers = {}
    while True:
        line = p.stdout.readline()
        if line in (b"\r\n", b""): break
        k, v = line.decode().split(":", 1); headers[k.lower()] = v.strip()
    return json.loads(p.stdout.read(int(headers["content-length"])))
def until(pred):
    while True:
        m = read()
        if pred(m): return m
def ms(t): return (time.perf_counter() - t) * 1000
send({"jsonrpc":"2.0","id":0,"method":"initialize","params":{}}); until(lambda m: m.get("id") == 0)
t = time.perf_counter()
send({"jsonrpc":"2.0","method":"textDocument/didOpen","params":{"textDocument":{"uri":uri,"languageId":"bloom","version":1,"text":text}}})
until(lambda m: m.get("method") == "textDocument/publishDiagnostics" and m["params"]["uri"] == uri)
print(f"open → diagnostics: {ms(t):.0f} ms")
lines = text.split("\n"); line = next(i for i, l in enumerate(lines) if "let " in l); col = lines[line].index("let ") + 4
samples = []
for i in range(10):
    t = time.perf_counter()
    send({"jsonrpc":"2.0","id":100+i,"method":"textDocument/hover","params":{"textDocument":{"uri":uri},"position":{"line":line,"character":col}}})
    until(lambda m: m.get("id") == 100+i); samples.append(ms(t))
samples.sort(); print(f"hover: median {samples[5]:.1f} ms, worst {samples[-1]:.1f} ms")
t = time.perf_counter()
send({"jsonrpc":"2.0","method":"textDocument/didChange","params":{"textDocument":{"uri":uri,"version":2},"contentChanges":[{"text":text + "\n// edit\n"}]}})
until(lambda m: m.get("method") == "textDocument/publishDiagnostics" and m["params"]["uri"] == uri)
print(f"edit → diagnostics: {ms(t):.0f} ms")
t = time.perf_counter()
send({"jsonrpc":"2.0","id":200,"method":"textDocument/completion","params":{"textDocument":{"uri":uri},"position":{"line":line,"character":col}}})
until(lambda m: m.get("id") == 200); print(f"completion: {ms(t):.0f} ms")
# The file's first public item: its references and a rename, across the package's files.
import re
found = next(((i, m) for i, l in enumerate(lines) for m in [re.search(r"\b(?:public|pub)\s+(?:struct|enum|func|view|class)\s+(\w+)", l)] if m), None)
if found:
    i, m = found
    position = {"line": i, "character": m.start(1)}
    t = time.perf_counter()
    send({"jsonrpc":"2.0","id":300,"method":"textDocument/references","params":{"textDocument":{"uri":uri},"position":position,"context":{"includeDeclaration":True}}})
    refs = until(lambda m: m.get("id") == 300).get("result") or []
    files = len({r["uri"] for r in refs})
    print(f"references of `{m.group(1)}`: {ms(t):.0f} ms ({len(refs)} in {files} files)")
    t = time.perf_counter()
    send({"jsonrpc":"2.0","id":301,"method":"textDocument/rename","params":{"textDocument":{"uri":uri},"position":position,"newName":m.group(1) + "2"}})
    until(lambda m: m.get("id") == 301); print(f"rename `{m.group(1)}`: {ms(t):.0f} ms")
send({"jsonrpc":"2.0","id":9,"method":"shutdown"}); send({"jsonrpc":"2.0","method":"exit"}); p.wait(timeout=10)
