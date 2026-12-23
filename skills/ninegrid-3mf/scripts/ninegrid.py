"""Offline NineGrid 60 mm, four-filament relief batch builder."""
import argparse
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
from zipfile import ZipFile, ZIP_DEFLATED

import numpy as np
from PIL import Image, ImageOps

HERE = Path(__file__).resolve().parent
CFG = json.loads((HERE.parent / "assets/p1s.json").read_text(encoding="utf8"))
PALETTE = {c["code"]: c for c in CFG["colors"]}
SETTINGS = "Metadata/project_settings.config"
N = 1024
GRAY = [0, 64, 128, 192, 255]
# Previously matched source swatches. A user-specified code takes precedence.
MATCH = {"#7ACABF": "10605", "#AAD1C9": "11601", "#3B1A5A": "10701"}


def rgb(code):
    return np.array(list(bytes.fromhex(PALETTE[code]["hex"][1:])), dtype=int)


def separate(path):
    with Image.open(path) as raw:
        im = ImageOps.exif_transpose(raw)
        if im.width != im.height:
            raise ValueError("请先确认正方形取景，未自动裁剪")
        if "A" in im.getbands() or "transparency" in im.info:
            rgba = im.convert("RGBA")
            im = Image.alpha_composite(Image.new("RGBA", im.size, "white"), rgba)
        im = im.convert("RGB")
    colors = im.getcolors(6)
    if colors:
        accents = [c for _, c in colors if max(c) != min(c)]
        if len(accents) == 1 and all(c in accents or c[0] in GRAY for _, c in colors):
            accent = accents[0]
            if im.size != (2048, 2048):
                im = im.resize((N, N), Image.Resampling.NEAREST)
            a = np.asarray(im)
            idx = np.where(np.all(a == accent, axis=2), 5, (a[:, :, 0].astype(int)+1)//64)
            if im.width == 2048:
                samples = idx.reshape(N, 2, N, 2).transpose(0, 2, 1, 3).reshape(-1, 4)
                votes = np.stack([(samples == i).sum(axis=1, dtype="uint8") for i in range(6)], axis=1)
                idx = votes.argmax(axis=1)
                ties = votes[np.arange(len(samples)), samples[:, 3]] == votes.max(axis=1)
                idx[ties] = samples[ties, 3]
            return idx.reshape(N, N), np.array(accent), "原色分离"

    # Grayscale line art with one hue, including antialiasing and JPEG noise.
    im = im.resize((N, N), Image.Resampling.BOX)
    a = np.asarray(im).astype(int)
    chroma = np.ptp(a, axis=2)
    hue = np.asarray(im.convert("HSV"))[:, :, 0].astype(int)
    weights = np.bincount(hue.ravel(), weights=np.maximum(chroma-12, 0).ravel(), minlength=256)
    peak = sum(np.roll(weights, shift) for shift in range(-4, 5)).argmax()
    distance = np.abs((hue-peak+128) % 256 - 128)
    strong = chroma >= 20
    near = distance <= 19
    if not (near & strong).any() or chroma[strong & ~near].sum() > chroma[strong].sum() * .1:
        raise ValueError("未找到单一主题色，请先在 NineGrid Studio 检查多色或灰阶分区")
    core = strong & near
    mask = near & (chroma >= max(12, np.median(chroma[core]) * .55))
    accent = np.rint(np.median(a[mask], axis=0)).astype(int)
    idx = (np.asarray(im.convert("L")).astype(int)+32)//64
    idx[mask] = 5
    return idx, accent, "色相分离"


def prepare(path, args, folder):
    idx, accent, mode = separate(path)
    share = float((idx == 5).mean())
    if not 0 < share < 1:
        raise ValueError("人物或主题色为空")
    source = "#" + bytes(map(int, accent)).hex().upper()
    code = args.overrides.get(path.stem.casefold()) or args.color or MATCH.get(source)
    if not code:
        candidates = [k for k in PALETTE if np.ptp(rgb(k)) >= 20]
        code = min(candidates, key=lambda k: int(((rgb(k)-accent)**2).sum()))
    gray_end = 1 + args.gray_layers
    ends = [1, gray_end, 14, 4]
    levels = [1, 3, gray_end+1, 9, 14, 18]
    codes = ["10101", "10105", "10100", code]
    steps = np.array(levels)[idx]
    if (steps == 2).any():
        raise ValueError("出现单层灰")
    height = (1200 + steps*80).astype("<u2")
    mat = PALETTE[code]
    print(f"{path.name} | {mode} {source} → {mat['series']} {mat['name']} {code} "
          f"| 主题色 {share:.2%} | 单层灰 0 | 实际层数 黑 1、深灰 {args.gray_layers}、白 {14-gray_end}、主题色 4 "
          f"| 人物截止层 1/{gray_end}/14", flush=True)
    if args.plan:
        return
    job = dict(name=path.stem, base=12, ends=ends, codes=codes)
    (folder / "job.json").write_text(json.dumps(job), encoding="utf8")
    height.tofile(folder / "height.bin")
    # Approximate surface color, solely for the model's plate thumbnails.
    values = [14, 14+70*2/args.gray_layers, 84+165/(14-gray_end),
              84+165*(9-gray_end)/(14-gray_end), 249]
    shades = [[round(v)]*3 for v in values] + [rgb(code).tolist()]
    preview = Image.fromarray(np.array(shades, dtype=np.uint8)[idx])
    for key, size, width in [("plate_1",512,456), ("plate_1_small",128,114),
                             ("top_1",512,120), ("pick_1",512,120)]:
        canvas = Image.new("RGBA", (size, size))
        tile = (Image.new("RGB", (width, width), "#5f0000") if key == "pick_1"
                else preview.resize((width, width), Image.Resampling.LANCZOS))
        canvas.paste(tile, ((size-width)//2,)*2)
        canvas.save(folder / (key+".png"))
    run(["node", HERE / "export.cjs", folder], folder)
    verify_mesh(folder / "model.3mf", height)
    return codes


def verify_mesh(model, expected):
    with ZipFile(model) as z, z.open("3D/Objects/object_1.model") as stream:
        raw = stream.read(56 * 1024**2).split(b"<vertices>")[1].split(b"</vertices>")[0]
    raw = raw.replace(b'<vertex x="', b'').replace(b'" y="', b' ').replace(b'" z="', b' ').replace(b'"/>', b'')
    xyz = np.fromstring(raw, dtype=np.float64, sep=" ").reshape(-1, 3)
    top = xyz[:N*N].reshape(N, N, 3)
    actual = np.rint((top[:, :, 2].T[::-1] - xyz[:, 2].min())*1000)
    if not (np.allclose(np.ptp(xyz, axis=0), [60, 60, 2.64]) and
            np.all(np.diff(top[:, :, 0], axis=0) > 0) and np.all(np.diff(top[:, :, 1], axis=1) > 0)
            and np.array_equal(actual, expected)):
        raise ValueError("网格尺寸、朝向或高度不一致")


def run(command, folder):
    opts = {}
    if os.name == "nt":
        startup = subprocess.STARTUPINFO()
        startup.dwFlags |= subprocess.STARTF_USESHOWWINDOW
        startup.wShowWindow = subprocess.SW_HIDE
        opts.update(startupinfo=startup, creationflags=subprocess.CREATE_NO_WINDOW)
    proc = subprocess.run(command, cwd=folder, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                          timeout=600, **opts)
    if proc.returncode:
        raise RuntimeError(f"{command[0]} 退出码 {proc.returncode} " +
                           proc.stdout[-600:].decode("utf8", "replace"))


def slice_model(folder, args, codes):
    run([args.bambu, "--slice", "1", "--arrange", "0", "--debug", "2", "--outputdir", ".",
         "--export-3mf", "sliced.3mf", "model.3mf"], folder)
    status = json.loads((folder / "result.json").read_text(encoding="utf8"))
    if status["return_code"] != 0:
        raise ValueError(status.get("error_string", "切片失败"))
    g = (folder / "plate_1.gcode").read_text(encoding="utf8", errors="replace")
    z = None
    changes = []
    for line in g.splitlines():
        if line.startswith("; Z_HEIGHT:"):
            z = round(float(line.split(":")[1]), 3)
        if re.fullmatch(r"T[0-3]", line):
            changes.append((line, z))
    expected = [("T1", 1.36), ("T2", round(1.2+.08*(2+args.gray_layers), 2)), ("T3", 2.40)]
    if changes != expected or "; total layer number: 29\n" not in g or "; max_z_height: 2.64\n" not in g:
        raise ValueError(f"请复查层数、高度或换料 {changes}")
    with ZipFile(folder / "sliced.3mf") as zf:
        cfg = json.loads(zf.read(SETTINGS))
    matrix = cfg["flush_volumes_matrix"]
    if len(matrix) != 16 or "; flush_volumes_matrix = "+",".join(map(str, matrix)) not in g:
        raise ValueError("冲刷量与切片不一致")
    with ZipFile(folder / "model.3mf") as src:
        base = json.loads(src.read(SETTINGS))
        if (base["filament_colour"] != [PALETTE[c]["hex"] for c in codes] or
                base["filament_ids"] != [PALETTE[c]["filament_id"] for c in codes]):
            raise ValueError("耗材色号或类型不一致")
        for key in ("filament_colour","filament_ids","printer_settings_id","filament_settings_id","flush_multiplier"):
            if cfg[key] != base[key]:
                raise ValueError("切片配置不匹配 "+key)
        base["flush_volumes_matrix"] = matrix
        dest = folder / "ready.3mf"
        checks = {x.filename:x.CRC for x in src.infolist() if x.filename != SETTINGS}
        with ZipFile(dest, "w", compression=ZIP_DEFLATED, compresslevel=3) as output:
            for key in src.namelist():
                output.writestr(key, json.dumps(base) if key == SETTINGS else src.read(key))
    with ZipFile(dest) as final:
        if (final.testzip() or json.loads(final.read(SETTINGS)) != base or
                checks != {x.filename:x.CRC for x in final.infolist() if x.filename != SETTINGS}):
            raise ValueError("成品校验失败")
    estimated = re.search(r"total estimated time: (.*)", g)
    print("切片通过 | 29 层 |", changes, "|", estimated[1] if estimated else "时间未知", flush=True)
    return dest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", nargs="+", type=Path)
    parser.add_argument("--output", type=Path, help="默认与原图同目录")
    parser.add_argument("--plan", action="store_true", help="只分析分色和耗材，不写入文件")
    parser.add_argument("--color", choices=PALETTE, help="全局主题色耗材编号")
    parser.add_argument("--material", action="append", default=[], metavar="STEM=CODE")
    parser.add_argument("--gray-layers", type=int, choices=[4,5], default=4)
    parser.add_argument("--bambu", type=Path, default=Path(os.environ.get("NINEGRID_BAMBU") or shutil.which("bambu-studio") or
                        Path(os.environ.get("ProgramFiles", "C:/Program Files")) / "Bambu Studio/bambu-studio.exe"))
    args = parser.parse_args()
    args.overrides = {}
    for pair in args.material:
        stem, _, code = pair.rpartition("=")
        if code not in PALETTE or stem.casefold() not in [f.stem.casefold() for f in args.files]:
            parser.error("无效的文件名或耗材编号 "+pair)
        args.overrides[stem.casefold()] = code
    args.bambu = args.bambu.resolve()
    errors = 0
    for path in args.files:
        target = (args.output or path.parent) / (path.stem+".3mf")
        try:
            if not args.plan and os.path.lexists(target):
                print("跳过已有文件", target)
                continue
            if not path.is_file():
                raise FileNotFoundError(path)
            if args.plan:
                prepare(path, args, None)
                continue
            if not args.bambu.is_file() or not shutil.which("node"):
                raise RuntimeError("未找到 Node 或 Bambu Studio，请检查 PATH 和 --bambu")
            target.parent.mkdir(parents=True, exist_ok=True)
            # Same-volume, no-replace publication on Windows and POSIX.
            with tempfile.TemporaryDirectory(prefix=".ninegrid-", dir=target.parent) as temp:
                folder = Path(temp).resolve()
                codes = prepare(path, args, folder)
                ready = slice_model(folder, args, codes)
                if os.name == "nt":
                    os.rename(ready, target.absolute())
                else:
                    os.link(ready, target.absolute())
                print("已保存", target.resolve(), flush=True)
        except Exception as exc:
            print(f"{path} | 失败 | {exc}", file=sys.stderr, flush=True)
            errors += 1
    return int(errors > 0)


if __name__ == "__main__":
    sys.exit(main())
