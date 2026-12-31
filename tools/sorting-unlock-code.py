#!/usr/bin/env python3
"""
tools/sorting-unlock-code.py — تولید «کد فعال‌سازی» آزمون گروه‌بندی برای بات تلگرام

کاربر پس از پایان دو آزمون رایگان، «شناسهٔ پرداخت» (مثل 7X8Q8ZQU-3) را از صفحهٔ test.html
به بات می‌دهد. بات بعد از تأیید پرداخت ۱۵٬۰۰۰ تومان، با همین الگوریتم کد ۸ حرفی را می‌سازد.
کلید مخفی باید دقیقاً با مقدار `secret` در assets/sorting/config.js یکسان باشد.

استفاده:
    python3 tools/sorting-unlock-code.py 7X8Q8ZQU-3
    python3 tools/sorting-unlock-code.py 7X8Q8ZQU-3 --secret "کلید-من"
"""

import argparse

ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
DEFAULT_SECRET = "hogwarts-watchhouse-sorting-2026"


def fnv1a(text: str) -> int:
    h = 0x811C9DC5
    for b in text.encode("utf-8"):
        h ^= b
        h = (h * 0x01000193) & 0xFFFFFFFF
    return h


def to_code(num: int, length: int) -> str:
    out = ""
    for _ in range(length):
        out = ALPHABET[num % len(ALPHABET)] + out
        num //= len(ALPHABET)
    return out


def unlock_code(secret: str, ref: str) -> str:
    ref = ref.strip().upper()
    return to_code(fnv1a(f"{secret}:{ref}"), 4) + to_code(fnv1a(f"{ref}:{secret}"), 4)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("ref", help="شناسهٔ پرداخت کاربر، مثل 7X8Q8ZQU-3")
    ap.add_argument("--secret", default=DEFAULT_SECRET)
    args = ap.parse_args()
    print(unlock_code(args.secret, args.ref))
