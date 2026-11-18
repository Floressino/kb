"""Isolated tests for PDF binding during page creation and updates."""

import unittest
import uuid
from contextlib import contextmanager
from unittest.mock import patch, Mock

from app.handlers import pages


USER_ID = str(uuid.uuid4())
SPACE_ID = str(uuid.uuid4())
PAGE_ID = str(uuid.uuid4())
PDF_ID = str(uuid.uuid4())

PDF_HTML = f'<p>Document</p><div data-pdf-id="{PDF_ID}"></div>'


class Request:
    user = {"user_id": USER_ID, "roles": []}


class TransactionTracker:
    def __init__(self):
        self.committed = False
        self.rolled_back = False
        self.connection = object()

    @contextmanager
    def transaction(self):
        try:
            yield self.connection
        except BaseException:
            self.rolled_back = True
            raise
        else:
            self.committed = True


class PdfPageSaveTests(unittest.TestCase):

    def setUp(self):
        self.req = Request()
        self.tx = TransactionTracker()

        self.payload = {
            "space_id": SPACE_ID,
            "title": "PDF Article",
            "content": PDF_HTML,
            "labels": [],
        }

        self.page = {
            "id": PAGE_ID,
            "space_id": SPACE_ID,
            "title": "Old title",
            "parent_id": None,
            "current_version": 1,
        }

    def environment(self, *, pdf_error=None):
        from contextlib import ExitStack

        stack = ExitStack()

        stack.enter_context(
            patch.object(pages.access, "csrf", return_value=self.payload)
        )
        stack.enter_context(
            patch.object(pages.access, "space", return_value=True)
        )
        stack.enter_context(
            patch.object(pages.access, "page", return_value=True)
        )
        stack.enter_context(
            patch.object(pages.db, "transaction", self.tx.transaction)
        )
        stack.enter_context(
            patch.object(pages, "_page", return_value=self.page)
        )

        query = stack.enter_context(
            patch.object(pages.db, "query", return_value={"id": PAGE_ID})
        )
        execute = stack.enter_context(
            patch.object(pages.db, "execute")
        )
        stack.enter_context(
            patch.object(pages, "_labels")
        )

        video = stack.enter_context(
            patch.object(pages.video_links, "bind_page_videos")
        )

        pdf = stack.enter_context(
            patch.object(
                pages.pdf_links,
                "bind_page_pdfs",
                side_effect=pdf_error,
            )
        )

        audit = stack.enter_context(
            patch.object(pages.audit, "log")
        )

        return stack, query, execute, video, pdf, audit

    def test_create_page_binds_pdf(self):
        stack, _, _, video, pdf, audit = self.environment()

        with stack:
            pages.create_page(self.req)

        pdf.assert_called_once_with(
            self.tx.connection, PAGE_ID, USER_ID, PDF_HTML
        )
        video.assert_called_once()
        audit.assert_called_once()
        self.assertTrue(self.tx.committed)
        self.assertFalse(self.tx.rolled_back)

    def test_update_page_binds_pdf(self):
        stack, _, _, video, pdf, audit = self.environment()

        with stack:
            pages.update_page(self.req, PAGE_ID)

        pdf.assert_called_once_with(
            self.tx.connection, PAGE_ID, USER_ID, PDF_HTML
        )
        video.assert_called_once()
        audit.assert_called_once()
        self.assertTrue(self.tx.committed)

    def test_html_is_sanitized_before_binding(self):
        self.payload["content"] = (
            f'<div data-pdf-id="{PDF_ID}" onclick="alert(1)"></div>'
        )

        stack, _, _, _, pdf, _ = self.environment()

        with stack:
            pages.create_page(self.req)

        bound_html = pdf.call_args.args[3]

        self.assertIn(f'data-pdf-id="{PDF_ID}"', bound_html)
        self.assertNotIn("onclick", bound_html)

    def test_pdf_error_rolls_back_create(self):
        stack, _, _, _, _, audit = self.environment(
            pdf_error=PermissionError("PDF ownership mismatch")
        )

        with stack:
            with self.assertRaises(PermissionError):
                pages.create_page(self.req)

        self.assertFalse(self.tx.committed)
        self.assertTrue(self.tx.rolled_back)
        audit.assert_not_called()

    def test_pdf_error_rolls_back_update(self):
        stack, _, _, _, _, audit = self.environment(
            pdf_error=PermissionError("PDF belongs to another page")
        )

        with stack:
            with self.assertRaises(PermissionError):
                pages.update_page(self.req, PAGE_ID)

        self.assertFalse(self.tx.committed)
        self.assertTrue(self.tx.rolled_back)
        audit.assert_not_called()


if __name__ == "__main__":
    unittest.main(verbosity=2)
