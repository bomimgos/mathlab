/** Texts to start from. */
const tex = String.raw;

export const TEMPLATES = Object.freeze([
  {
    title: 'Article', about: 'Title, sections and formulas.',
    text: tex`\documentclass[11pt]{article}
\usepackage[margin=2.5cm]{geometry}
\usepackage{amsmath,amssymb}
\usepackage{graphicx}

\title{A short article}
\author{Your name}
\date{\today}

\begin{document}
\maketitle

\section{Introduction}
Write text here, with formulas such as $e^{i\pi} + 1 = 0$ in a line, or on their own:
\[
  \int_{-\infty}^{\infty} e^{-x^2} \, dx = \sqrt{\pi}.
\]

\section{A calculation}
Lines of a calculation stay aligned at the equals sign:
\begin{align}
  (a + b)^2 &= a^2 + ab + ba + b^2 \\
            &= a^2 + 2ab + b^2.
\end{align}

\section{A graph}
Put the cursor here and choose Graph to insert what is open in the 2D, 3D or Nodes tab.

\end{document}
`,
  },
  {
    title: 'Homework', about: 'Numbered problems with solutions.',
    text: tex`\documentclass[11pt]{article}
\usepackage[margin=2.5cm]{geometry}
\usepackage{amsmath,amssymb,amsthm}
\usepackage{enumitem}
\usepackage{graphicx}
\setlength{\parindent}{0pt}

\newcounter{problem}
\newenvironment{problem}{\stepcounter{problem}\bigskip\textbf{Problem \theproblem.} }{\par}
\newenvironment{solution}{\smallskip\textit{Solution.} }{\hfill$\square$\par}

\begin{document}
\textbf{Your name \hfill Course \hfill \today}
\hrule

\begin{problem}
  Find the derivative of $f(x) = x^2 \sin x$.
\end{problem}
\begin{solution}
  By the product rule,
  \[
    f'(x) = 2x \sin x + x^2 \cos x.
  \]
\end{solution}

\begin{problem}
  Answer each part.
  \begin{enumerate}[label=(\alph*)]
    \item First part
    \item Second part
  \end{enumerate}
\end{problem}
\begin{solution}
  Write here.
\end{solution}

\end{document}
`,
  },
  {
    title: 'Lecture notes', about: 'Definitions, theorems and proofs, with a table of contents.',
    text: tex`\documentclass[11pt]{article}
\usepackage[margin=2.5cm]{geometry}
\usepackage{amsmath,amssymb,amsthm}
\usepackage{graphicx}
\usepackage[hidelinks]{hyperref}

\newtheorem{theorem}{Theorem}[section]
\newtheorem{lemma}[theorem]{Lemma}
\theoremstyle{definition}
\newtheorem{definition}[theorem]{Definition}
\newtheorem{example}[theorem]{Example}

\title{Lecture notes}
\author{Your name}

\begin{document}
\maketitle
\tableofcontents

\section{Continuity}
\begin{definition}
  A function $f$ is \emph{continuous} at $a$ if $\lim_{x \to a} f(x) = f(a)$.
\end{definition}

\begin{theorem}[Intermediate values]\label{thm:between}
  Let $f$ be continuous on $[a, b]$ with $f(a) < 0 < f(b)$. Then $f(c) = 0$ for some $c$ between $a$ and $b$.
\end{theorem}
\begin{proof}
  Halve the interval again and again, and keep the half where the sign changes.
\end{proof}

\section{Examples}
\begin{example}
  By Theorem~\ref{thm:between}, $x^3 + x - 1$ has a zero between $0$ and $1$.
\end{example}

\end{document}
`,
  },
  {
    title: 'Slides', about: 'A presentation with beamer.',
    text: tex`\documentclass{beamer}
\usetheme{Madrid}
\usepackage{graphicx}

\title{A presentation}
\author{Your name}
\date{\today}

\begin{document}

\begin{frame}
  \titlepage
\end{frame}

\begin{frame}{First slide}
  \begin{itemize}
    \item One idea for each slide
    \item Formulas work as usual: $a^2 + b^2 = c^2$
  \end{itemize}
\end{frame}

\end{document}
`,
  },
  {
    title: 'Empty page', about: 'Only what every text needs.',
    text: tex`\documentclass[11pt]{article}
\usepackage{amsmath}
\usepackage{graphicx}

\begin{document}

\end{document}
`,
  },
]);
