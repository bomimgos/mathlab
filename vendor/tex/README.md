# LaTeX in the browser

`busytex.bin` is pdfTeX compiled to WebAssembly and `busytex.js` starts it. `texmf.bin` holds the LaTeX files and fonts. Both `.bin` files are gzip files, about 37 MB together, and are loaded the first time the LaTeX tab opens.

| Part | From | Licence |
| --- | --- | --- |
| Program | [busytex](https://github.com/busytex/busytex), release `build_wasm_4499aa69fd3cf77ad86a47287d9a5193cf5ad993_7936974349_1`, built from the TeX Live 2023 source | pdfTeX is GPL 2 or later. busytex calls its own build files MIT |
| LaTeX and most packages | the TeX Live 2023 data files of the same release | see `LICENSE.TL`; mostly LPPL 1.3c |
| pgfplots, tikz-cd, esint, soul, ulem, xfrac | the TeX Live 2026 archive on CTAN | LPPL or GPL, each package says which |
| Times, Helvetica, Palatino and Courier (URW copies), mathpazo | Ubuntu package `texlive-fonts-recommended` 2023.20240207-1 | GPL with a font exception |

Documents made with these programs belong to their authors: the licences cover the program and the packages, not the pages.

Making the files again: unpack the release with `tools/tex/unpack.cjs`, take single packages out with `tools/tex/pick.cjs`, choose what to keep with `tools/tex/trim.sh`, and write the two archives with `tools/tex/pack.js`. The scripts expect their downloads in `/tmp/tex`.
