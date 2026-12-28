"""Pasa los renders maestros a lo que usa la web: videos AV1 y H.264, posters y el «peor cuadro» de las pruebas de contraste.

Uso: python codificar.py <carpeta con dia-esc.mp4, noche-esc.mp4, dia-mov.mp4 y noche-mov.mp4> [dia-esc ...]
"""
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image

RAIZ = Path(__file__).resolve().parents[2]
VIDEOS = RAIZ / "src/assets/ruta-viva"
PEOR = RAIZ / "tests/styles/peor-cuadro"
COLOR = ["-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"]
# Un cuadro clave cada dos segundos: al cambiar de tema hay que saltar al mismo instante del otro video sin espera.
COMUN = ["-an", "-g", "60", "-movflags", "+faststart", *COLOR]
# (sufijo, ancho, códec, calidad)
VERSIONES = {
    "esc": [("1440-av1", 2560, "av1", 38), ("1080-av1", 1920, "av1", 36), ("1080-h264", 1920, "h264", 25)],
    "mov": [("alta-av1", 1080, "av1", 40), ("alta-h264", 720, "h264", 25)],
}


def ffmpeg(*args: object) -> None:
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", *map(str, args)], check=True, env={**os.environ, "SVT_LOG": "1"})


def codificar(maestro: Path, momento: str, sufijo: str, ancho: int, codec: str, calidad: int) -> str:
    salida = VIDEOS / f"{momento}-{sufijo}.mp4"
    escala = ["-vf", f"scale={ancho}:-2:flags=lanczos"]
    if codec == "av1":
        # 10 bits: los degradados del cielo de noche no se cortan en franjas.
        opciones = ["-c:v", "libsvtav1", "-preset", 4, "-crf", calidad, "-pix_fmt", "yuv420p10le", "-svtav1-params", "tune=0:lp=2"]
    else:
        opciones = ["-c:v", "libx264", "-preset", "slow", "-crf", calidad, "-pix_fmt", "yuv420p", "-profile:v", "high", "-aq-mode", 3]
    ffmpeg("-i", maestro, *escala, *opciones, *COMUN, salida)
    return f"{salida.name}: {salida.stat().st_size / 1e6:.2f} MB"


def poster(maestro: Path, momento: str, forma: str) -> None:
    ffmpeg("-i", maestro, "-frames:v", 1, "-q:v", 2, VIDEOS / f"{momento}-{forma}.jpg")


def peor_cuadro(maestro: Path, momento: str, forma: str) -> None:
    """Punto por punto, el color menos conveniente de todos los cuadros: el más oscuro de día y el más claro de noche."""
    ancho, alto = (320, 180) if forma == "ancha" else (180, 320)
    crudo = subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-i", str(maestro), "-vf", f"scale={ancho}:{alto}:flags=area", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
        check=True, capture_output=True).stdout
    cuadros = np.frombuffer(crudo, np.uint8).reshape(-1, alto, ancho, 3)
    curva = ((np.arange(256) / 255) ** 2.2).astype(np.float32)
    luz = 0.2126 * curva[cuadros[..., 0]] + 0.7152 * curva[cuadros[..., 1]] + 0.0722 * curva[cuadros[..., 2]]
    cual = luz.argmin(0) if momento == "dia" else luz.argmax(0)
    PEOR.mkdir(parents=True, exist_ok=True)
    Image.fromarray(np.take_along_axis(cuadros, cual[None, :, :, None], 0)[0]).save(PEOR / f"{momento}-{forma}.png", optimize=True)


def main() -> None:
    carpeta = Path(sys.argv[1])
    VIDEOS.mkdir(parents=True, exist_ok=True)
    # De a uno: el AV1 de 1440p ya ocupa más de un giga de memoria, y dos a la vez dejaron sin aire a una máquina de 16 GB.
    for nombre in sys.argv[2:] or ["dia-esc", "noche-esc", "dia-mov", "noche-mov"]:
        momento, tipo = nombre.split("-")
        maestro, forma = carpeta / f"{nombre}.mp4", "ancha" if tipo == "esc" else "alta"
        poster(maestro, momento, forma)
        peor_cuadro(maestro, momento, forma)
        for version in VERSIONES[tipo]:
            print(codificar(maestro, momento, *version), flush=True)


if __name__ == "__main__":
    main()
