def register(r):
    from . import admin, pages, search, labels, history, moderation, competencies, testing, videos, pdfs, pdf_imports, pdf_images
    # Legacy filesystem media/PDF and comments are incompatible with schema v4.
    for mod in (admin, pages, search, labels, history, moderation, competencies, testing, videos, pdfs, pdf_imports, pdf_images):
        mod.register(r)
