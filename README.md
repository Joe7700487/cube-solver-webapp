# Cube Solver Webapp

This is a standalone starter webapp for a Rubik's cube camera workflow.

## What it does
- Shows a webcam preview
- Lets you edit one face at a time with a simple color grid
- Builds a facelet string for the cube state
- Sends that state to a local backend endpoint for solving

## Run it
From this folder, run:

```bash
python server.py
```

Then open http://127.0.0.1:8000 in your browser.

Before clicking Solve, start the Java threephase API in the sibling `tnoodle-lib` repo:

```bash
cd ..\tnoodle-lib
.\gradlew.bat :threephase:run --args="--api"
```

The webapp sends solve requests directly to http://127.0.0.1:8081/api/solve.

## Notes
- The current version uses a simple manual face editor rather than full sticker OCR.
- The Java API accepts a 96-character facelet string and returns the threephase solution.
