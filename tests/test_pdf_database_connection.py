"""Read-only PostgreSQL connection test for the PDF module."""

from app import db


EXPECTED_DATABASE = "kb_pdf_test"


def main():
    print("=== TEST 1: DATABASE IDENTITY ===")

    result = db.query(
        "SELECT current_database() AS database_name",
        one=True,
    )

    database_name = result["database_name"]

    print("Connected database:", database_name)

    if database_name != EXPECTED_DATABASE:
        raise RuntimeError(
            "Unsafe database target: " + str(database_name)
        )

    print("PASS: connected to isolated test database")

    print("=== TEST 2: PDF TABLE ACCESS ===")

    result = db.query(
        "SELECT count(*) AS total FROM pdf_uploads",
        one=True,
    )

    assert result["total"] == 0

    print("PASS: PDF table accessible and empty")

    print("=== TEST 3: TRANSACTION CONNECTION ===")

    with db.transaction() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT current_database()"
            )
            database_name = cursor.fetchone()[0]

            if database_name != EXPECTED_DATABASE:
                raise RuntimeError(
                    "Unsafe transaction database: "
                    + str(database_name)
                )

    print("PASS: transaction uses isolated test database")

    print("ALL PDF DATABASE CONNECTION TESTS PASSED")


if __name__ == "__main__":
    main()
