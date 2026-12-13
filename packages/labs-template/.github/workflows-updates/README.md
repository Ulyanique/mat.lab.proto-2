# workflows-updates

Папка-«почтовый ящик» для GitHub Actions workflow.

**Зачем:** токен GitHub App в этой среде не имеет permission `workflows` и не может
пушить файлы в `.github/workflows/` (Git отклоняет push с ошибкой
`refusing to allow a GitHub App to create or update workflow`).

**Как переносить:** агент кладёт/обновляет workflow здесь, человек переносит файл в
`.github/workflows/` вручную:

```bash
mkdir -p .github/workflows && cp .github/workflows-updates/*.yml .github/workflows/
```

После переноса файл в `workflows-updates/` можно удалить (или оставить — папка игнорируется GitHub).

## Содержимое

- `ci.yml` — CI: `typecheck → lint → test → build` на Node 20 (npm-кэш).
