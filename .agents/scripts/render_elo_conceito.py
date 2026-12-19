from pathlib import Path
import fitz

source = Path("attached_assets/elo_crianca_conceito_prototipo_1787969252117.pdf")
output = Path(".agents/outputs/elo_conceito_pages")
output.mkdir(parents=True, exist_ok=True)

document = fitz.open(source)
for index, page in enumerate(document):
    pixmap = page.get_pixmap(matrix=fitz.Matrix(2, 2), alpha=False)
    pixmap.save(output / f"page-{index + 1:02d}.png")

print(f"Rendered {document.page_count} pages to {output}")