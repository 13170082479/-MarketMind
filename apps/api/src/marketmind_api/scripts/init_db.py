from marketmind_api.db.init import create_all_tables


def main() -> None:
    create_all_tables()
    print("MarketMind database tables created.")


if __name__ == "__main__":
    main()

