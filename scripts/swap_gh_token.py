#!/usr/bin/env python3
"""Replace the embedded credential in origin remote URL with a new token."""
import re
import subprocess
import sys


def masked(url: str) -> str:
    return re.sub(r"//[^@/]+@", "//***:***@", url)


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit("usage: swap_gh_token.py <token>")
    token = sys.argv[1].strip()
    url = subprocess.check_output(
        ["git", "remote", "get-url", "origin"], text=True
    ).strip()
    print("old remote (masked):", masked(url))
    if "@" in url:
        new_url = re.sub(
            r"^(https://)([^@]+)@",
            lambda m: m.group(1) + "SaqibMehdi123:" + token + "@",
            url,
        )
    else:
        new_url = url.replace("https://", "https://SaqibMehdi123:" + token + "@", 1)
    subprocess.check_call(["git", "remote", "set-url", "origin", new_url])
    print("new remote (masked):", masked(new_url))


if __name__ == "__main__":
    main()
