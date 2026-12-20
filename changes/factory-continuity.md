---
section: fixed
---
- Factory builders now wait for scheduled quota resets, find late pull requests and avoid repeated repairs on unchanged checks. The PM can resume CI-only pauses after both branches pass.
- Factory issues can wait for declared dependencies and a healthy default branch. Factory pull requests are checked against supported repository verification contracts before push.
