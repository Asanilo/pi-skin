"""Compare fresh Pi processes on the same generated session. Linux, no model calls."""
import fcntl
import json
import os
from pathlib import Path
import pty
import select
import shutil
import signal
import struct
import tempfile
import termios
import time
import uuid

PI = shutil.which("pi")
ROOT = Path(__file__).resolve().parents[1]
STAMP = "2026-01-01T00:00:00.000Z"


def session(path):
    with path.open("w") as stream:
        def emit(**data):
            print(json.dumps(dict(**data, timestamp=STAMP),separators=(",",":")), file=stream)

        emit(type="session", version=3, id=str(uuid.uuid4()), cwd=str(path.parent.parent))
        parent = None
        for n in range(1000):
            key = f"{n+1:08x}"
            msg = dict(timestamp=1767225600000, role="user")
            text = f"Review example {n}"
            if n % 2:
                text = f"**Sample {n}**\n\n| Field | Value |\n|---|---|\n| size | {n} |\n\nEND-{n}"
                tokens = dict(input=1, output=1, cacheRead=0, cacheWrite=0)
                msg.update(role="assistant", provider="demo", model="example",
                           api="openai-completions", stopReason="stop",
                           usage=dict(**tokens, totalTokens=2, cost=dict(**tokens, total=2)))
            msg["content"] = [dict(type="text", text=text)]
            emit(type="message", id=key, parentId=parent, message=msg)
            parent = key


def run(skin):
    with tempfile.TemporaryDirectory() as home:
        base = Path(home)
        (base/"bin").mkdir()
        for name in ("fd","rg"):
            if shutil.which(name):
                (base/"bin"/name).symlink_to(shutil.which(name))
        packages = [str(ROOT / sub) for sub in ("open-tui", "tidy", ".")] if skin else []
        (base/"settings.json").write_text(json.dumps(dict(
            packages=packages, tuiMode="fullscreen", quietStartup="header")))
        provider = dict(baseUrl="http://127.0.0.1:1", api="openai-completions",
                        apiKey="demo", models=[dict(id="example", name="Example")])
        (base/"models.json").write_text(json.dumps(dict(providers=dict(demo=provider))))
        (base/"open-tui.json").write_text('{"header":false,"inlineFooter":true}')
        path = base/"sessions"/"sample.jsonl"
        path.parent.mkdir()
        session(path)
        start = time.monotonic()
        pid, fd = pty.fork()
        if not pid:
            os.chdir(home)
            fcntl.ioctl(0, termios.TIOCSWINSZ, struct.pack("hhhh", 36, 112, 0, 0))
            os.execve(PI, [PI, "--session", str(path), "--offline", "-na", "-nc", "-ns", "--no-mcp"],
                      dict(HOME=home, PATH=os.environ["PATH"], LANG="C.UTF-8", TERM="xterm-256color",
                           PI_OFFLINE="1", PI_CODING_AGENT_DIR=home, PI_SKIP_VERSION_CHECK="1",
                           PI_BETTER_RENDER_TEX="off", PI_BETTER_RENDER_FONT_DOWNLOAD="0"))

        def wait_for(marker):
            deadline = time.monotonic() + 20
            output = b""
            while time.monotonic() < deadline:
                if select.select([fd], [], [], 0.15)[0]:
                    output = output[-65536:] + os.read(fd, 65536)
                    if b"Failed to load extension" in output:
                        raise RuntimeError("Extension failed to load")
                    if marker in output:
                        return time.monotonic()
            raise TimeoutError(marker)

        try:
            first = wait_for(b"END-999")
            os.write(fd, b"/reload")
            time.sleep(0.15)
            reload_start = time.monotonic()
            os.write(fd, b"\r")
            ready = wait_for(b"Reloaded")
            os.write(fd, b"\x1b[<64;10;12M" * 4)
            os.write(fd, b"smokecheck")
            wait_for(b"smokecheck")
            status = Path(f"/proc/{pid}/status").read_text().splitlines()
            rss = next(int(line.split()[1]) for line in status if line.startswith("VmRSS:"))
            print(f"{'skin' if skin else 'base'}   first {first-start:.2f}s   "
                  f"reload {ready-reload_start:.2f}s   RSS {rss/1024:.0f} MiB", flush=True)
        finally:
            os.kill(pid, signal.SIGKILL)
            os.close(fd)
            os.waitpid(pid, 0)


if __name__ == "__main__":
    if PI is None:
        raise SystemExit("pi must be on PATH")
    run(False)
    run(True)
