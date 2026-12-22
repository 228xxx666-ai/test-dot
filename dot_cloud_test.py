"""Add two integers. Run tests with: python3 -m doctest dot_cloud_test.py."""

import argparse


def add(a: int, b: int) -> int:
    """Return the sum of two integers.

    >>> add(2, 3)
    5
    >>> add(-5, 2)
    -3
    >>> add(0, 0)
    0
    >>> add(12, -12)
    0
    """
    return a + b


def main() -> None:
    parser = argparse.ArgumentParser(description="Add two integers.")
    parser.add_argument("a", type=int)
    parser.add_argument("b", type=int)
    args = parser.parse_args()
    print(add(args.a, args.b))


if __name__ == "__main__":
    main()
