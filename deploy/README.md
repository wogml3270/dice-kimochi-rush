# GitHub Actions 배포 워크플로 (보관용)

`github-pages-workflow.yml`은 GitHub Pages 자동 배포 워크플로입니다.

Pickle의 GitHub 연결 앱에는 현재 **워크플로 파일 쓰기(`workflows`) 권한이 없어**
`.github/workflows/deploy.yml` 경로로는 푸시가 거부됩니다
(`refusing to allow a GitHub App to create or update workflow ... without workflows permission`).

지금은 `gh-pages` 브랜치에 빌드 산출물을 올려 Pages(Deploy from a branch → `gh-pages` / `/`)로
배포하고 있습니다. Actions 자동 배포로 바꾸려면 연결에 그 권한을 준 뒤 이 파일을
`.github/workflows/deploy.yml`로 옮기면 됩니다.
