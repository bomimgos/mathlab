set -e; cd /tmp/tex; rm -rf slim; D=slim/tex; mkdir -p $D/tex/latex $D/tex/generic $D/fonts/{tfm,type1,enc,map} $D/web2c
B=root/texlive/texmf-dist; X=root/texmf/texmf-dist
cp -r $B/tex/latex/* $D/tex/latex/; for d in xebaposter emoji enigma babelbib luacolor newpax auto-pst-pdf-lua ifplatform awesomebox psnfss-x; do rm -rf $D/tex/latex/$d; done
cp -r $B/tex/generic/* $D/tex/generic/; for d in context gates hyph-utf8 hyphen hyphenex dehyph enctex librarian lt3luabridge texapi yax unicode-data enigma config luatex85 tex-ini-files; do rm -rf $D/tex/generic/$d; done
rm -rf $D/tex/generic/colorprofiles; cp -r root/texlive/tex/latex/* $D/tex/latex/ 2>/dev/null || true
for p in mathtools booktabs caption float microtype xcolor listings parskip enumitem titlesec cancel physics siunitx fancyvrb setspace multirow tcolorbox adjustbox collectbox wrapfig sectsty textcase soul ulem units nicefrac was esint stmaryrd xfrac csquotes cleveref bbm bbm-macros dsfont doublestroke mathdots braket algorithms algorithmicx comment lipsum changepage tocloft mdframed needspace zref varwidth environ trimspaces epstopdf ragged2e everysel mhchem chemgreek pdfpages eso-pic pdflscape translator translations xpatch xargs ifoddpage relsize marginnote footmisc empheq thmtools fp ifmtarg cases polynom systeme calrsfs jknapltx rsfs changes vmargin tensor extarrows interval accents blkarray nicematrix eqparbox arydshln makecell l3experimental float extpfeil fixmath beamer pgf textpos fancybox xifthen tasks exam esvect esdiff commath diffcoeff derivative xstring lastpage framed xkeyval mleftright; do [ -d $X/tex/latex/$p ] && cp -r $X/tex/latex/$p $D/tex/latex/ || echo -n "no:$p "; done; echo
for g in pgf xstring xkeyval alphalph catchfile mleftright witharrows; do cp -r $X/tex/generic/$g $D/tex/generic/; done
for f in lm amsfonts cm latex-fonts rsfs pdftex knuth-lib etex; do mkdir -p $D/fonts/tfm/public; cp -r $B/fonts/tfm/public/$f $D/fonts/tfm/public/; done
mkdir -p $D/fonts/type1/public; for f in lm amsfonts rsfs; do cp -r $B/fonts/type1/public/$f $D/fonts/type1/public/; done
for f in stmaryrd esint esvect; do for t in tfm type1; do [ -d $X/fonts/$t/public/$f ] && cp -r $X/fonts/$t/public/$f $D/fonts/$t/public/ || echo "nofont $t $f"; done; done
mkdir -p $D/fonts/tfm/jknappen; cp -r $B/fonts/tfm/jknappen/ec $D/fonts/tfm/jknappen/
for f in symbol zapfding; do mkdir -p $D/fonts/type1/urw $D/fonts/tfm/adobe; cp -r $B/fonts/type1/urw/$f $D/fonts/type1/urw/; cp -r $B/fonts/tfm/adobe/$f $D/fonts/tfm/adobe/;done
cp -r $B/fonts/enc/* $D/fonts/enc/; 
mkdir -p $D/fonts/map/pdftex $D/fmt; cp $B/texmf-var/fonts/map/pdftex/updmap/pdftex.map $D/fonts/map/pdftex/; cp $B/texmf-var/web2c/pdftex/pdflatex.fmt $D/fmt/; cp $B/web2c/texmf.cnf $D/web2c/
find $X/fonts/map \( -name 'stmaryrd.map' -o -name 'esint.map' -o -name 'esvect.map' \) -exec cat {} \; >> $D/fonts/map/pdftex/pdftex.map
find slim \( -name '*.dvi' -o -name 'README*' -o -name '*.lua' -o -name '*.dtx' -o -name '*.def.bak' -o -name '*-20[0-9][0-9]-*.sty' \) -delete
for d in latex/{esint,pgfplots,tikz-3dplot,tikz-cd,xfrac} generic/{soul,ulem,pgfplots,tikz-cd}; do s=pick/texlive/texmf-dist/tex/$d; [ -d $s ] && cp -r $s $D/tex/$(dirname $d)/; done
mkdir -p $D/fonts/type1/public/esint $D/fonts/tfm/public/esint; cp pick/texlive/texmf-dist/fonts/tfm/public/esint/*.tfm $D/fonts/tfm/public/esint/; cp pick/texlive/texmf-dist/fonts/type1/public/esint-type1/*.pfb $D/fonts/type1/public/esint/
rm -f $D/fonts/tfm/public/lm/{cs,l7x,qx,t5,texnansi}-* $(find $D -name '*.pfm' -o -name '*.lua'); rm -rf $D/tex/generic/babel/locale; rm -f $(find $D/tex/latex/lipsum -name '*.ltd.tex' | grep -v 'lipsum.ltd.tex' )
rm -f $D/fonts/type1/public/lm/{lmdunh10,lmduno10,lmu10,lmvtk10,lmvtko10,lmvtl10,lmvtlo10,lmssq8,lmssqbo8,lmssqbx8,lmssqo8}.pfb
U=debs/x/usr/share/texlive/texmf-dist/fonts # texlive-fonts-recommended_2023.20240207-1: the standard PostScript fonts and mathpazo
for f in times helvetic palatino courier; do for t in tfm/adobe vf/adobe type1/urw; do mkdir -p $D/fonts/$t; cp -r $U/$t/$f $D/fonts/$t/; done; cat $U/map/dvips/$f/*.map >> $D/fonts/map/pdftex/pdftex.map; done
for t in tfm vf type1; do mkdir -p $D/fonts/$t/public; cp -r $U/$t/public/mathpazo $D/fonts/$t/public/; done; find $U/map -path '*mathpazo*' -name '*.map' -exec cat {} \; >> $D/fonts/map/pdftex/pdftex.map
