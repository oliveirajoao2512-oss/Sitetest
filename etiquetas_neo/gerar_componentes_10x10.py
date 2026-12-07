"""Etiquetas NEO Polímeros 10x10 cm - componentes das estruturas (EN0105)."""
import io
from PIL import Image, ImageChops
from reportlab.lib.units import mm
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader, simpleSplit
from reportlab.graphics.barcode import code128
from reportlab.pdfgen import canvas

ORANGE = HexColor("#E8761E"); DARK = HexColor("#3A3A3C"); GRAY = HexColor("#8A8A8E")
W, H = 100*mm, 100*mm

COMPONENTES = [
 ("08002019801", "RESERVATORIO GEM BCAR HB/NB SUPERIOR"),
 ("08002019901", "RESERVATORIO GEM BCAR HB/NB INFERIOR"),
 ("08002020001", "BOMBA SIMPLES GEM BCAR NB"),
 ("08002020101", "BOMBA DUPLA GEM BCAR HB"),
 ("08002020201", "GROMMET BOMBA GEM BCAR / BSUV"),
 ("08002020301", "GROMMET TUBO GEM BCAR / BSUV"),
 ("08002021501", "RESERVATORIO GEM BSUV - SUPERIOR"),
 ("08002021601", "RESERVATORIO GEM BSUV - INFERIOR"),
 ("08002027301", "BOMBA SIMPLES JCCC1 - 1999-1WP0130EN"),
 ("08002038901", "MANGUEIRA DIANTEIRA - RESERVATORIO GEM JCCC1"),
 ("08101037201", "MANGUEIRA ASM - WSWA PUMP"),
 ("08101037301", "MANGUEIRA ASM-R / WDO WA SOLV CNTNR"),
 ("08101037401", "MANGUEIRA ASM-WSWA PUMP"),
 ("08101037501", "MANGUEIRA ASM-R / WDO WA SOLV CNTNR"),
]

im = Image.open("logo_neo_original.png").convert("RGB")
bbox = ImageChops.invert(im.convert("L")).point(lambda p: 255 if p > 25 else 0).getbbox()
im = im.crop(bbox); im = im.resize((im.width*10, im.height*10), Image.LANCZOS)
buf = io.BytesIO(); im.save(buf, "PNG"); buf.seek(0)
LOGO = ImageReader(buf); LR = im.width/im.height

def etiqueta(c, x, y, cod, desc):
    c.saveState(); c.translate(x, y)
    c.setFillColor(white); c.setStrokeColor(HexColor("#C9C9CC")); c.setLineWidth(.8)
    c.roundRect(0, 0, W, H, 3*mm, fill=1, stroke=1)
    c.setFillColor(ORANGE); c.rect(0, H-4*mm, W, 4*mm, fill=1, stroke=0)
    lh = 18*mm; lw = lh*LR
    c.drawImage(LOGO, (W-lw)/2, H-7*mm-lh, width=lw, height=lh)
    c.setStrokeColor(ORANGE); c.setLineWidth(1.6); c.line(8*mm, 68*mm, W-8*mm, 68*mm)
    c.setFillColor(GRAY); c.setFont("Helvetica-Bold", 10); c.drawCentredString(W/2, 62*mm, "CÓDIGO")
    c.setFillColor(DARK); c.setFont("Helvetica-Bold", 38); c.drawCentredString(W/2, 50*mm, cod)
    c.setFillColor(ORANGE); c.rect(W/2-12*mm, 45*mm, 24*mm, 1.6*mm, fill=1, stroke=0)
    # descrição: maior fonte que caiba em até 3 linhas
    maxw = W-16*mm
    for fs in (22, 20, 18, 16, 14, 12):
        lines = simpleSplit(desc, "Helvetica-Bold", fs, maxw)
        if len(lines) <= (2 if fs >= 18 else 3): break
    lead = fs*1.2
    top, bottom = 41*mm, 24*mm
    block = (len(lines)-1)*lead*0.3528*mm + fs*0.3528*mm*0.7
    ytxt = (top+bottom)/2 + block/2 - fs*0.3528*mm*0.7
    c.setFillColor(DARK); c.setFont("Helvetica-Bold", fs)
    for i, ln in enumerate(lines): c.drawCentredString(W/2, ytxt - i*lead*0.3528*mm, ln)
    bw = .5*mm
    bc = code128.Code128(cod, barHeight=11*mm, barWidth=bw, quiet=False)
    while bc.width > W-16*mm: bw -= .01*mm; bc = code128.Code128(cod, barHeight=11*mm, barWidth=bw, quiet=False)
    bc.drawOn(c, (W-bc.width)/2, 11*mm)
    c.setFillColor(DARK); c.rect(0, 0, W, 8*mm, fill=1, stroke=0)
    c.setFillColor(white); c.setFont("Helvetica-Bold", 10); c.drawCentredString(W/2, 2.8*mm, "NEO POLÍMEROS · IDENTIFICAÇÃO DE COMPONENTE")
    c.restoreState()

c = canvas.Canvas("etiquetas_componentes_10x10_individual.pdf", pagesize=(W, H))
for it in COMPONENTES: etiqueta(c, 0, 0, *it); c.showPage()
c.save()

c = canvas.Canvas("etiquetas_componentes_10x10_A4.pdf", pagesize=A4)
mx = (A4[0]-2*W)/2; my = (A4[1]-2*H)/2
for i, it in enumerate(COMPONENTES):
    k = i % 4
    if i and k == 0: c.showPage()
    etiqueta(c, mx+(k % 2)*W, A4[1]-my-(k//2+1)*H, *it)
c.save()
