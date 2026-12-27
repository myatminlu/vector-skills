"""The packages that the scripts need (numpy, Pillow). `need()` at the top of a script goes on with a Python that has them.

They go into one folder of their own, never into the Python of the system: $VIDEO_MAKER_VENV, else ~/.cache/video-maker/venv, else the folder for temporary files. Made once, about 60 MB.
"""
import importlib.util, os, pathlib, subprocess, sys, tempfile
BIN = "Scripts/python.exe" if os.name == "nt" else "bin/python"
def need(*names):
    if all(importlib.util.find_spec(n) for n in names): return
    if os.environ.get("VIDEO_MAKER_AGAIN"): sys.exit(f"these packages are missing: {', '.join(names)}")
    own = os.environ.get("VIDEO_MAKER_VENV"); places = [pathlib.Path(own)] if own else [pathlib.Path.home() / ".cache/video-maker/venv", pathlib.Path(tempfile.gettempdir()) / "video-maker-venv"]; py = next((p / BIN for p in places if (p / "ready").exists()), None)
    for p in places if not py else []:
        try:
            p.parent.mkdir(parents=True, exist_ok=True); print(f"first use: numpy and Pillow go into {p}", file=sys.stderr); subprocess.run([sys.executable, "-m", "venv", p], check=True); subprocess.run([p / BIN, "-m", "pip", "-q", "install", "--disable-pip-version-check", "numpy>=2", "pillow>=11"], check=True); (p / "ready").touch(); py = p / BIN; break
        except (OSError, subprocess.CalledProcessError) as e: print(f"  not there: {e}", file=sys.stderr)
    if not py: sys.exit("no place for numpy and Pillow: python3 -m venv somewhere, install them there and set VIDEO_MAKER_VENV")
    os.environ["VIDEO_MAKER_AGAIN"] = "1"
    again = [str(py), *sys.orig_argv[1:]]                                                        # the whole line as it was called: sys.argv has lost the text of -c, the name of -m and options such as -I
    if os.name == "nt": sys.exit(subprocess.run(again).returncode)                               # execv of Windows does not wait for the end
    os.execv(py, again)
