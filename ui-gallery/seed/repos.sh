#!/usr/bin/env bash
# repos.sh <folder> <repo ...> - the practice repos the seeds name, made once: shop, kit and notes-folder hold a commit each, and
# big holds a branch of 400 changed files of its own, cut from main before main gained 413 more (the shape of a
# branch whose diff must read from the fork point, never from main's tip).
set -euo pipefail
R=$1
shift
mkdir -p "$R"
plain() {
    [ -d "$R/$1/.git" ] && return
    mkdir -p "$R/$1" && cd "$R/$1"
    git init -q -b main
    git config user.email gallery@example.invalid && git config user.name Gallery
    echo "# $1" > README.md && git add -A && git commit -qm "start $1"
}
big=false
for repo; do if [ "$repo" = big ]; then big=true; else plain "$repo"; fi; done
[ "$big" = false ] || [ -d "$R/big/.git" ] && exit 0
mkdir -p "$R/big" && cd "$R/big"
git init -q -b main
git config user.email gallery@example.invalid && git config user.name Gallery
mkdir -p src/account src/booking
printf 'export function deleteAccount(id) {\n  return db.users.delete(id);\n}\n' > src/account/delete.ts
for i in $(seq 1 13); do printf 'export const rule%s = %s;\n' "$i" "$i" > "src/booking/rule-$i.ts"; done
echo "# big" > README.md
git add -A && git commit -qm "start big"
git init -q --bare "$R/big.git" && git remote add origin "$R/big.git" && git push -q origin main && git remote set-head origin main
git checkout -qb fix/BIG-2273-delete-account-without-loyalty-user
printf 'export function deleteAccount(id) {\n  const user = db.users.find(id);\n  if (!user) return db.accounts.softDelete(id);\n  return db.users.delete(id);\n}\n' > src/account/delete.ts
for i in $(seq 1 399); do d=packages/pkg-$(( (i - 1) / 20 + 1 )); mkdir -p "$d"; printf 'export const value%s = "%s";\n' "$i" "$i" > "$d/file-$i.ts"; done
git add -A && git commit -qm "[BIG-2273] delete the account when the loyalty user is missing"
git push -q origin fix/BIG-2273-delete-account-without-loyalty-user
git checkout -q main
mkdir -p vendor
for i in $(seq 1 400); do printf 'export const other%s = %s;\n' "$i" "$i" > "vendor/other-$i.ts"; done
for i in $(seq 1 13); do printf 'export const rule%s = %s * 2;\n' "$i" "$i" > "src/booking/rule-$i.ts"; done
git add -A && git commit -qm "main moves on: 413 files changed by other work"
git push -q origin main
git checkout -q fix/BIG-2273-delete-account-without-loyalty-user
