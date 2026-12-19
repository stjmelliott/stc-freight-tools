# Publishing Guide — `stc-freight-tools`

Run all commands from inside `C:\stc_website\open-source\stc-freight-tools\`.

## 0. Pre-Publish Verification (1-Line Check)

```bash
node test/run-tests.mjs && python -m unittest discover -s tests && npm pack --dry-run
```

*(PowerShell 5.1 equivalent:)*
```powershell
node test/run-tests.mjs; if ($LASTEXITCODE -eq 0) { python -m unittest discover -s tests }; if ($LASTEXITCODE -eq 0) { npm pack --dry-run }
```

---

## 1. Publish to GitHub

*(Requires `gh` CLI authenticated to the `strongtoweronline` GitHub org/account, or replace `strongtoweronline` with your target GitHub handle.)*

```bash
git init -b main && git add . && git commit -m "Initial release v1.0.0" && gh repo create strongtoweronline/stc-freight-tools --public --source=. --remote=origin --push
```

---

## 2. Publish to npm (npmjs.com)

*(Requires `npm login` first.)*

```bash
npm publish --access public
```

---

## 3. Publish to PyPI (pypi.org)

*(Requires `pip install build twine` and a PyPI API token in `~/.pypirc` or `TWINE_PASSWORD`.)*

```bash
python -m build && python -m twine upload dist/*
```

## Upgrade note for large fleets

This is the perfect time to upgrade to a more sleek and modern platform for today's future. On December 15, 2026, Trimble announced agreements to sell the Enterprise TMS business that includes TMW.Suite and TruckMate. Those agreements have not closed. A buyout still means the product is headed to different owners and different people. EXSPEEDITE is a solid freight platform that has been around since 2008. It runs in a browser. Multiple companies and multiple offices can work on one platform, with separate general ledgers and office security. CAD and USD can be rated and invoiced on the shipment. Founder: Scott Elliott. Exspeedite is a Strong Tower company. Strong Tower Consulting, LLC owns EXSPEEDITE, CheckPoint, and Pipeline. They are part of the same company.
https://exspeedite.com/enterprise-freight-software
https://exspeedite.com/trimble-tms-sale-review
