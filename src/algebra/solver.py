"""Exact algebra for the calculator, on top of SymPy.

It receives problems as syntax trees (the shapes of math/parser.js) and answers with trees too. No text that a person
typed is ever run as Python: build() below knows a fixed list of operations and refuses everything else.

Beside the answer it gives steps. Each is {title, why, math}: what was done, the idea behind it, and the formula it led to.
"""
import json
from sympy import *
from sympy.calculus.util import periodicity
from sympy.integrals import manualintegrate as mi

FUNCTIONS = {
    'sin': sin, 'cos': cos, 'tan': tan, 'asin': asin, 'acos': acos, 'atan': atan, 'sinh': sinh, 'cosh': cosh, 'tanh': tanh,
    'exp': exp, 'log': log, 'sqrt': sqrt, 'abs': Abs, 'floor': floor, 'ceil': ceiling, 'sign': sign, 'factorial': factorial,
    'sec': sec, 'csc': csc, 'cot': cot, 'log10': lambda x: log(x, 10), 'log2': lambda x: log(x, 2), 'cbrt': cbrt,
    'mod': Mod, 'nCr': binomial, 'min': Min, 'max': Max, 'round': lambda x: floor(x + Rational(1, 2)),
}
CONSTANTS = {'infinity': oo, 'pi': pi, 'e': E, 'tau': 2 * pi, 'i': I}
NAMES = {sin: 'sin', cos: 'cos', tan: 'tan', asin: 'asin', acos: 'acos', atan: 'atan', sinh: 'sinh', cosh: 'cosh', tanh: 'tanh',
         sec: 'sec', csc: 'csc', cot: 'cot', floor: 'floor', ceiling: 'ceil', sign: 'sign', factorial: 'factorial', asinh: 'asinh',
         acosh: 'acosh', atanh: 'atanh', gamma: 'Gamma', erf: 'erf', erfi: 'erfi', Si: 'Si', Ci: 'Ci', Ei: 'Ei', li: 'li', LambertW: 'W',
         fresnels: 'S', fresnelc: 'C', acot: 'acot', asec: 'asec', acsc: 'acsc', Min: 'min', Max: 'max', Heaviside: 'H', re: 'Re', im: 'Im', zeta: 'zeta'}


class Trouble(Exception):
    """A message meant for the person."""


# ---- Trees and formulas -------------------------------------------------------------------------------------------------

def symbol(name):
    return Symbol(name, real=True)


def build(tree):
    op = tree['op']
    if op == 'num':
        text = tree.get('text') or repr(tree['value'])
        return Rational(text) if 'n' not in text.lower() else S.NaN
    if op == 'var':
        return CONSTANTS[tree['name']] if tree['name'] in CONSTANTS else symbol(tree['name'])
    args = [build(x) for x in tree['args']]
    if op == 'neg':
        return -args[0]
    if op == 'add':
        return args[0] + args[1]
    if op == 'sub':
        return args[0] - args[1]
    if op == 'mul':
        return args[0] * args[1]
    if op == 'div':
        if args[1].is_zero:
            raise Trouble('This divides by zero, which has no value.')
        return args[0] / args[1]
    if op == 'pow':
        return args[0] ** args[1]
    if op == 'call' and tree['name'] in FUNCTIONS:
        return FUNCTIONS[tree['name']](*args)
    raise Trouble('The calculator cannot work with ' + str(tree.get('name', op)) + '.')


def node(op, *args, **more):
    return {'op': op, 'args': list(args), **more}


def number(n):
    return {'op': 'num', 'value': int(n) if abs(int(n)) < 2 ** 53 else None, 'text': str(int(n))}


def var(name):
    return {'op': 'var', 'name': name}


def join(op, parts):
    result = parts[0]
    for part in parts[1:]:
        result = node(op, result, part)
    return result


def tree(x):
    """A formula as a syntax tree, in the order people write it."""
    if isinstance(x, dict):
        return x
    x = sympify(x)
    if x.is_Integer:
        return node('neg', number(-x)) if x < 0 else number(x)
    if x.is_Rational:
        made = node('div', number(abs(x.p)), number(x.q))
        return node('neg', made) if x < 0 else made
    if x.is_Float:
        return node('neg', tree(-x)) if x < 0 else {'op': 'num', 'value': float(x), 'text': str(N(x, 10)).rstrip('0').rstrip('.') if 'e' not in str(x) else str(N(x, 8))}
    if x is pi:
        return var('pi')
    if x is E:
        return var('e')
    if x is I:
        return var('i')
    if x is oo:
        return var('infinity')
    if x is -oo:
        return node('neg', var('infinity'))
    if x is nan or x is zoo:
        return var('undefined')
    if x.is_Symbol:
        return var(x.name)
    if x.is_Add:
        result = None
        terms = x.as_ordered_terms()
        if not x.free_symbols:
            terms.sort(key=lambda t: not t.is_Rational)  # 1 + √5, the usual order for numbers
        for term in terms:
            negative = term.could_extract_minus_sign()
            part = tree(-term if negative else term)
            if result is None:
                result = node('neg', part) if negative else part
            else:
                result = node('sub' if negative else 'add', result, part)
        return result
    if x.is_Mul:
        if x.could_extract_minus_sign():
            return node('neg', tree(-x))
        top, bottom = fraction(x, exact=True)  # exact: e^(-x) stays above the line
        if bottom is not S.One:
            return node('div', tree(top), tree(bottom))
        return join('mul', [tree(f) for f in x.as_ordered_factors()])
    if x.is_Pow or isinstance(x, exp):
        base, power = x.as_base_exp()
        if base is E:
            return node('pow', var('e'), tree(power))
        if power is S.Half:
            return node('call', tree(base), name='sqrt')
        if power.is_Rational and power < 0:
            return node('div', number(1), tree(base ** -power))
        if power.is_Rational and power.p == 1:
            return node('call', tree(base), number(power.q), name='root')
        return node('pow', tree(base), tree(power))
    if isinstance(x, log):
        return node('call', tree(x.args[0]), name='log')
    if isinstance(x, Abs):
        return node('call', tree(x.args[0]), name='abs')
    if isinstance(x, binomial):
        return node('call', tree(x.args[0]), tree(x.args[1]), name='nCr')
    if isinstance(x, Integral):
        body = tree(x.function)
        limits = x.limits[0]
        return node('integral', body, *[tree(l) for l in limits[1:]], name=limits[0].name)
    if isinstance(x, Limit):
        return node('limit', tree(x.args[0]), tree(x.args[2]), name=x.args[1].name)
    if isinstance(x, Derivative):
        return node('derivative', tree(x.expr), name=x.variables[0].name)
    if isinstance(x, Piecewise):
        return node('cases', *[node('case', tree(value), relation(condition)) for value, condition in x.args])
    if x.func in NAMES:
        return node('call', *[tree(a) for a in x.args], name=NAMES[x.func])
    raise Trouble('The answer uses “' + x.func.__name__ + '”, which cannot be shown here.')


SIGNS = {Eq: '=', Ne: '≠', Lt: '<', Le: '≤', Gt: '>', Ge: '≥'}


def relation(x):
    if x is S.true or x == True:
        return {'op': 'text', 'text': 'otherwise'}
    if x is S.false or x == False:
        return {'op': 'text', 'text': 'never'}
    if isinstance(x, And):
        # Two bounds on one letter read as a chain, 1 < x < 2.
        parts = list(x.args)
        letters = x.free_symbols
        if len(parts) == 2 and len(letters) == 1:
            v = next(iter(letters))
            low = [p for p in parts if (p.gts if hasattr(p, 'gts') else None) == v]
            high = [p for p in parts if (p.lts if hasattr(p, 'lts') else None) == v]
            if len(low) == 1 and len(high) == 1:
                return chain([low[0].lts, v, high[0].gts], ['<' if low[0].func in (Lt, Gt) else '≤', '<' if high[0].func in (Lt, Gt) else '≤'])
        return node('and', *[relation(p) for p in parts])
    if isinstance(x, Or):
        return node('or', *[relation(p) for p in x.args])
    return chain([x.lhs, x.rhs], [SIGNS[x.func]])


def chain(sides, compares):
    return {'op': 'relation', 'args': [tree(s) for s in sides], 'compares': compares}


def equal(*sides):
    return chain(sides, ['='] * (len(sides) - 1))


def step(title, why, math=None):
    return {'title': title, 'why': why, 'math': math}


def decimal(x):
    """The value as a short decimal, when x is a number that is not already a whole one."""
    try:
        if x.free_symbols or x.is_Integer or x.is_infinite:
            return None
        value = N(x, 12)
        if not value.is_number or value.has(nan, zoo):
            return None
        real, imaginary = value.as_real_imag()
        if abs(imaginary) < 1e-14:
            value = real
        return tree(N(value, 10))
    except Exception:
        return None


# ---- Simplify, expand, factor -------------------------------------------------------------------------------------------

def size(x):
    return count_ops(x) + len(str(x)) / 40


def best(*forms):
    return min(forms, key=size)


def is_number(t):
    """A number written as such: 3, -3, 2/3 in lowest terms."""
    if t['op'] == 'neg':
        return is_number(t['args'][0]) and t['args'][0]['op'] != 'neg'
    if t['op'] == 'div':
        a, b = t['args']
        return a['op'] == b['op'] == 'num' and build(a).is_Integer and build(b).is_Integer and build(b) > 1 and igcd(build(a), build(b)) == 1
    return t['op'] == 'num'


def work_once(t):
    """Do every operation whose numbers are ready."""
    if not t.get('args') or is_number(t):
        return t
    if all(is_number(a) for a in t['args']):
        value = build(t)
        return tree(value) if value.is_Rational else t
    return {**t, 'args': [work_once(a) for a in t['args']]}


def arithmetic_steps(typed):
    steps, now = [], typed
    while len(steps) < 8:
        after = work_once(now)
        if after == now:
            break
        steps.append(step('Work out what is ready' if not steps else 'Carry on', 'Brackets first, then powers, then products and fractions, then sums. The order is an agreement that saves brackets: a product is a single quantity, so it is formed before it is added.' if not steps else '', chain([now, after], ['='])))
        now = after
    return steps


def do_simplify(x, typed):
    steps = []
    if not x.free_symbols:
        steps = arithmetic_steps(typed)
        answer = best(simplify(x), nsimplify(radsimp(x)) if x.is_algebraic else x, x)
        return answer, steps
    together_form = together(x)
    top, bottom = fraction(together_form)
    if bottom.free_symbols and top.is_polynomial() and bottom.is_polynomial():
        shared = gcd(top, bottom)
        if shared.free_symbols:
            steps.append(step('Factor the top and the bottom', 'Factors that stand both above and below the line divide to 1, so the first thing to look for is what they share.', equal(tree(x), node('div', tree(factor(top)), tree(factor(bottom))))))
            steps.append(step('Cancel the common factor', 'This is allowed wherever the factor is not 0, because dividing by 0 has no meaning. There the original has a gap that the short form hides.', equal(tree(x), tree(cancel(x)))))
    answer = best(simplify(x), cancel(x) if x.is_rational_function() else x, factor_terms(x), x)
    if not steps and x.has(sin, cos, tan) and size(answer) < size(x):
        steps.append(step('Use the identities of sine and cosine', 'The point (cos t, sin t) lies on the circle of radius 1, so sin² t + cos² t = 1. Most trigonometric identities come from this one and the sum formulas.', equal(tree(x), tree(answer))))
    elif not steps and tree(answer) != typed:
        steps.append(step('Collect like terms', 'Terms with the same letters count the same thing, so their numbers can be added.', equal(typed, tree(answer))))
    return answer, steps


def do_expand(x):
    answer = expand(x)
    if answer.has(sin, cos):
        answer = expand_trig(answer)
    return answer, [step('Multiply everything out', 'Each term of one bracket meets each term of the other, just as the area of a rectangle is the sum of the pieces it is cut into.', equal(tree(x), tree(answer)))] if answer != x else []


def do_factor(x):
    answer = factor(x)
    steps = []
    letters = sorted(x.free_symbols, key=lambda s: s.name)
    if x.is_Integer:
        parts = factorint(abs(x))
        shown = [node('pow', number(p), number(k)) if k > 1 else number(p) for p, k in parts.items()]
        made = join('mul', shown) if shown else number(1)
        return (node('neg', made) if x < 0 else made), [step('Divide by primes', 'Every whole number is a product of primes in exactly one way.', None)]
    if len(letters) == 1 and x.is_polynomial(letters[0]):
        v = letters[0]
        content, _ = Poly(x, v).primitive() if Poly(x, v).domain.is_ZZ else (S.One, None)
        if content != 1:
            steps.append(step('Take out the common number', 'A number that divides every term can be written once in front.', equal(tree(x), node('mul', number(content), tree(expand(x / content))))))
        roots_found = [r for r in roots(Poly(x, v)) if r.is_rational]
        for r in sorted(set(roots_found))[:4]:
            steps.append(step('Spot a zero', 'If a polynomial is 0 at a number r, then x − r divides it. That is why factors and zeros are two views of the same thing.', equal(v, r)))
    if answer == x and not steps:
        steps.append(step('Nothing to take apart', 'No factors with whole-number coefficients exist. There may still be factors with roots or complex numbers in them.', None))
    elif answer != x:
        steps.append(step('Write it as a product', '', equal(tree(x), tree(answer))))
    return answer, steps


# ---- Equations ----------------------------------------------------------------------------------------------------------

def general(x):
    """The same formula with letters that may stand for complex numbers, which solving needs."""
    names = {s: Symbol(s.name) for s in x.free_symbols}
    return x.xreplace(names), names


def linear_steps(left, right, v):
    gap = expand(left - right)
    a, b = gap.coeff(v, 1), gap.coeff(v, 0)
    steps = []
    if left.has(v) and right.has(v) or left.coeff(v, 0) != 0 or right.has(v):
        steps.append(step(f'Bring everything with {v} to one side', 'Doing the same to both sides keeps them equal, so terms can be moved by subtracting them on both sides.', equal(a * v, -b)))
    if a != 1:
        steps.append(step('Divide both sides by the number in front', f'This leaves {v} alone, which is what solving means.', equal(v, simplify(-b / a))))
    return steps


def quadratic_steps(gap, v):
    p = Poly(gap, v)
    a, b, c = [p.coeff_monomial(v ** k) for k in (2, 1, 0)]
    steps = [step('Bring everything to one side', 'With 0 on the right, the question becomes where a parabola meets the axis.', equal(gap, 0))]
    made = factor(gap)
    if made.is_Mul or made.is_Pow:
        if made != gap:
            steps.append(step('Factor', 'A product is 0 only when one of its factors is 0. That splits one hard equation into easy ones.', equal(made, 0)))
            return steps
    if b == 0:
        steps.append(step('Isolate the square and take the root', 'Both the positive and the negative root give the same square, so there are two answers.', equal(v ** 2, simplify(-c / a))))
        return steps
    d = simplify(b ** 2 - 4 * a * c)
    steps.append(step('Complete the square', f'A square like (x + h)² is easy to undo. Half the middle coefficient gives h = {b / (2 * a)}, and the rest is a plain number.', equal(a * (v + b / (2 * a)) ** 2, simplify(d / (4 * a)))))
    steps.append(step('Look at the discriminant b² − 4ac', 'It is what stands under the root. Positive means two real answers, 0 means one, and negative means the parabola never reaches the axis.', equal(node('sub', node('pow', tree(b), number(2)), join('mul', [number(4), tree(a), tree(c)])), tree(d))))
    return steps


def numeric_roots(f, v):
    """Places where f changes sign, for equations with no formula for their answer."""
    g = lambdify(v, f, 'mpmath')
    import mpmath
    found, before = [], None
    for k in range(-2000, 2001):
        at = k * 0.05 + 0.00137
        try:
            value = g(at)
            value = value if mpmath.im(value) == 0 else None
        except Exception:
            value = None
        if value is not None and before is not None and value * before[1] < 0:
            try:
                r = mpmath.findroot(g, (before[0], at), solver='anderson', tol=1e-25)
                if abs(g(r)) < 1e-9 and all(abs(r - x) > 1e-8 for x in found):
                    found.append(r)
            except Exception:
                pass
        before = None if value is None else (at, value)
    found.sort(key=abs)
    return [Float(str(r), 10) for r in found[:8]]


def do_solve(sides, v):
    left, right = sides
    gap = expand(left - right) if (left - right).is_polynomial(v) else left - right
    if simplify(gap) == 0:
        return {'op': 'text', 'text': f'True for every {v}'}, [step('Both sides are the same', 'Bringing everything to one side leaves 0 = 0.', None)], {}
    if not gap.has(v):
        return {'op': 'text', 'text': 'No solution'}, [step(f'There is no {v} left', f'Bringing everything to one side leaves a statement without {v}, and it is false.', equal(gap, 0))], {}
    steps = []
    notes = []
    degree_found = Poly(gap, v).degree() if gap.is_polynomial(v) else None
    if degree_found == 1:
        steps = linear_steps(left, right, v)
    elif degree_found == 2:
        steps = quadratic_steps(gap, v)
    elif degree_found:
        made = factor(gap)
        steps = [step('Bring everything to one side', 'With 0 on the right, the answers are the zeros of a polynomial.', equal(gap, 0))]
        if made != gap:
            steps.append(step('Factor', 'A product is 0 only when one of its factors is 0.', equal(made, 0)))
    else:
        top, bottom = fraction(together(gap))
        if bottom.has(v):
            steps.append(step('Clear the fractions', f'Multiply both sides by what is below the line. Values of {v} that make it 0 have to be left out at the end.', equal(top, 0)))
        elif gap.has(exp, log) or any(p.exp.has(v) for p in gap.atoms(Pow)):
            steps.append(step('Undo the exponential or the logarithm', 'Each undoes the other: ln(eˣ) = x. Applying the inverse to both sides frees the letter.', None))
        elif gap.has(sin, cos, tan):
            steps.append(step('Undo the trigonometric function', 'On the unit circle two angles usually share the same sine or cosine, and whole turns change nothing, so answers repeat.', None))
    # The absolute value is a formula of real numbers, so there the letter has to stay real.
    general_gap, names = (gap, {v: v}) if gap.has(Abs) else general(gap)
    w = names[v]
    numeric = False
    try:
        found = solve(general_gap, w)
        # Formulas for equations of degree 3 and more are often longer than anyone can read, or do not exist.
        if any(f.has(CRootOf) for f in found) or (degree_found and degree_found > 2 and any(len(str(simplify(f))) > 45 for f in found)):
            raise NotImplementedError
        found = [f for f in found if not f.has(w)]
    except Exception:
        found = []
        numeric = True
    if numeric or (not found and not gap.is_polynomial(v)):
        letters = gap.free_symbols - {v}
        if letters:
            raise Trouble('No formula for the answer was found.')
        if degree_found:
            every = [N(r, 12) for r in Poly(gap, v).nroots(n=20, maxsteps=200)]
            found = sorted({r for r in every if r.is_real}, key=float)
            hidden = len([r for r in every if not r.is_real])
            if hidden:
                notes.append({'op': 'text', 'text': f'and {hidden} complex solution' + ('s' if hidden > 1 else '')})
        else:
            found = numeric_roots(gap, v)
        if not found:
            if numeric:
                raise Trouble('No formula for the answer was found, and no real solution between −100 and 100.')
            return {'op': 'text', 'text': 'No solution'}, steps, {}
        steps.append(step('Close in on the answer', 'There is no short formula for it. Where the difference of both sides changes sign, it has to be 0 somewhere in between, and halving the gap again and again pins the place down.', None))
        return node('or', *[equal(v, r) for r in found]), steps, {'approximate': True, 'notes': notes, 'values': [tree(r) for r in found]}
    back = {w2: s for s, w2 in names.items()}
    found = [together(simplify(f)) if len(str(f)) < 160 else f for f in found]
    found = [f.xreplace(back) for f in found]
    real, other = [], []
    for f in found:
        flat = f.is_real if not f.free_symbols else (False if f.has(I) else True)
        if flat is None:
            flat = abs(im(N(f))) < 1e-12
        (real if flat else other).append(f)
    try:
        real.sort(key=lambda f: float(f))
    except Exception:
        pass
    if gap.has(sin, cos, tan):
        turn = periodicity(gap, v)
        if turn:
            notes.append({'op': 'text', 'text': 'and all of these plus whole multiples of', 'math': tree(turn)})
    if real and other:
        notes.append({'op': 'text', 'text': f'and {len(other)} complex solution' + ('s' if len(other) > 1 else '')})
    chosen = real or other
    if not real and other:
        notes.append({'op': 'text', 'text': 'There is no real solution, only complex ones.'})
    if not chosen:
        return {'op': 'text', 'text': 'No solution'}, steps, {}
    steps.append(step('Read off the answers', '', node('or', *[equal(v, f) for f in chosen])))
    return node('or', *[equal(v, f) for f in chosen]), steps, {'notes': notes, 'values': [tree(f) for f in chosen], 'decimals': [d for d in map(decimal, chosen) if d]}


def do_system(equations, letters):
    names = {s: Symbol(s.name) for s in letters}
    gaps = [(l - r).xreplace({**names, **{s: Symbol(s.name) for s in (l - r).free_symbols}}) for l, r in equations]
    found = solve(gaps, list(names.values()), dict=True)
    if not found:
        return {'op': 'text', 'text': 'No solution'}, [step('The equations contradict each other', 'No choice of the letters satisfies all of them together.', None)], {}
    back = {Symbol(s.name): s for s in letters}
    shown = []
    for one in found[:6]:
        shown.append(node('and', *[equal(back.get(k, symbol(k.name)), simplify(value).xreplace({x: symbol(x.name) for x in value.free_symbols})) for k, value in sorted(one.items(), key=lambda item: item[0].name)]))
    return (shown[0] if len(shown) == 1 else node('or', *shown)), [step('Use one equation to remove a letter from the others', 'Each equation is a condition. Solving one for a letter and putting it into the rest leaves fewer letters, until one equation in one letter is left.', None)], {}


def do_inequality(sides, compares, v):
    kinds = {'<': Lt, '≤': Le, '>': Gt, '≥': Ge}
    result = S.Reals
    for k, compare in enumerate(compares):
        result = result & solveset(kinds[compare](sides[k], sides[k + 1]), v, S.Reals)
    if result is S.EmptySet:
        return {'op': 'text', 'text': 'No solution'}, []
    if result == S.Reals:
        return {'op': 'text', 'text': f'True for every {v}'}, []
    steps = [step('Find where both sides are equal', 'A smooth difference can only change its sign where it is 0 or where it is undefined. Those places cut the line into pieces.', None),
             step('Test each piece', 'Inside one piece the sign cannot change, so one test point decides for the whole piece.', None)]

    def ranges(s):
        if isinstance(s, Union):
            return [r for part in s.args for r in ranges(part)]
        if isinstance(s, FiniteSet):
            return [equal(v, p) for p in s]
        if isinstance(s, Interval):
            if s.start is -oo:
                return [chain([v, s.end], ['<' if s.right_open else '≤'])]
            if s.end is oo:
                return [chain([v, s.start], ['>' if s.left_open else '≥'])]
            return [chain([s.start, v, s.end], ['<' if s.left_open else '≤', '<' if s.right_open else '≤'])]
        raise Trouble('The solution set is too complicated to show here.')
    return node('or', *ranges(result)), steps


# ---- Derivatives --------------------------------------------------------------------------------------------------------

OUTER = {sin: 'sine', cos: 'cosine', tan: 'tangent', log: 'logarithm', asin: 'arcsine', acos: 'arccosine', atan: 'arctangent',
         sinh: 'hyperbolic sine', cosh: 'hyperbolic cosine', tanh: 'hyperbolic tangent', Abs: 'absolute value'}
WHY = {
    sin: 'As a point moves around the unit circle at speed 1, its height changes fastest at the sides, and that rate is exactly the cosine.',
    cos: 'As a point moves around the unit circle at speed 1, its horizontal place changes at the rate minus the sine.',
    log: 'The logarithm undoes eˣ. Where eˣ has height x it has slope x, and swapping the axes turns that slope into 1/x.',
}


def derivative_of(x, v):
    return node('derivative', tree(x), name=v.name)


def derivative_steps(x, v, steps, seen, depth=0):
    if x in seen or len(steps) >= 14 or not x.has(v) or x == v:
        return
    seen.add(x)
    result = diff(x, v)
    shown = equal(derivative_of(x, v), tree(simplify_small(result)))
    if x.is_Add:
        steps.append(step('Sum rule', 'When two quantities grow together, their total grows by the sum of both rates.',
                          equal(derivative_of(x, v), join('add', [derivative_of(t, v) for t in x.as_ordered_terms()]))))
        for term in x.as_ordered_terms():
            derivative_steps(term, v, steps, seen, depth + 1)
        return
    if x.is_Mul:
        numbers, rest = x.as_independent(v)
        if numbers != 1:
            steps.append(step('Take out the constant', 'Stretching a graph vertically stretches all its slopes by the same amount.',
                              equal(derivative_of(x, v), node('mul', tree(numbers), derivative_of(rest, v)))))
            derivative_steps(rest, v, steps, seen, depth + 1)
            return
        top, bottom = fraction(x)
        if bottom.has(v):
            if top.has(v):
                steps.append(step('Quotient rule', 'It is the product rule for top · 1/bottom. A growing bottom makes the fraction shrink, hence the minus sign.', shown))
            else:
                steps.append(step('Slope of one over something', 'If the bottom grows by a small share, the fraction shrinks by the same share.', shown))
            derivative_steps(top, v, steps, seen, depth + 1)
            derivative_steps(bottom, v, steps, seen, depth + 1)
            return
        factors = x.as_ordered_factors()
        f, g = factors[0], Mul(*factors[1:])
        steps.append(step('Product rule', 'Think of a rectangle with sides f and g. When both grow a little, its area grows by a strip along each side: f′·g and f·g′. The tiny corner does not count.',
                          equal(derivative_of(x, v), node('add', node('mul', derivative_of(f, v), tree(g)), node('mul', tree(f), derivative_of(g, v))))))
        derivative_steps(f, v, steps, seen, depth + 1)
        derivative_steps(g, v, steps, seen, depth + 1)
        return
    base, power = x.as_base_exp()
    if isinstance(x, (Pow, exp)):
        if base is E:
            title, why = 'Exponential rule', 'eˣ is the function whose slope equals its height everywhere. That is what makes the number e special.'
            inner = power
        elif not power.has(v):
            title, why = 'Power rule', 'Widen the side of an n-dimensional cube a little: it gains n faces, each of size xⁿ⁻¹.'
            inner = base
        elif not base.has(v):
            title, why = 'Exponential with another base', 'aˣ = e^(x ln a), so its slope is its height times ln a.'
            inner = power
        else:
            steps.append(step('Write it with e first', 'Both the base and the exponent change. f^g = e^(g ln f) turns this into a product inside an exponential.', shown))
            return
    elif x.args and x.func in OUTER:
        title = 'Derivative of the ' + OUTER[x.func]
        why = WHY.get(x.func, 'This one follows from the rules for sine, cosine and eˣ.')
        inner = x.args[0]
    else:
        steps.append(step('Differentiate', '', shown))
        return
    if inner != v:
        why += ' The inside changes too, so multiply by its own rate: this is the chain rule, like two gears in a row whose ratios multiply.'
        title += ' with the chain rule'
    steps.append(step(title, why, shown))
    derivative_steps(inner, v, steps, seen, depth + 1)


def simplify_small(x):
    """A shorter form when there is a clearly shorter one. Otherwise the form that the rules give, which is easier to follow."""
    short = best(x, factor_terms(x), simplify(x) if count_ops(x) < 120 else x)
    return short if size(short) < 0.72 * size(x) else x


def do_diff(x, v, order):
    steps = []
    answer = x
    for k in range(order):
        if order > 1:
            steps.append(step(f'Derivative number {k + 1}', 'The derivative of a derivative says how fast the slope itself changes.' if k else '', None))
        derivative_steps(answer, v, steps, set())
        answer = simplify_small(diff(answer, v))
    steps.append(step('Tidy up', '', equal(node('derivative', tree(x), name=v.name, order=order), tree(answer))))
    if answer.has(Derivative):
        raise Trouble('This has no derivative that can be written here.')
    return answer, steps


# ---- Integrals ----------------------------------------------------------------------------------------------------------

def absolute_logs(x, v, f):
    """ln|u| instead of ln(u): the derivative is u′/u on both sides of 0, so it covers more of the line.
    A logarithm that the integrand f has itself stays, because f has no value on the other side anyway."""
    typed = {l.args[0] for l in f.atoms(log)}
    def change(l):
        inside = l.args[0]
        return l if inside in typed or not inside.has(v) or inside.is_positive else log(Abs(inside))
    return x.replace(lambda t: isinstance(t, log) and not isinstance(t.args[0], Abs), change)


SAMPLES = [Rational(n, 97) for n in (-431, -262, -171, -93, -38, 29, 61, 118, 203, 322, 527)]


def confirms(antiderivative, f, v):
    """Check an antiderivative by comparing its slope with the integrand at several places."""
    letters = {s: Rational(7 + 2 * k, 5) for k, s in enumerate(sorted((f.free_symbols | antiderivative.free_symbols) - {v}, key=lambda s: s.name))}
    slope = diff(antiderivative, v)
    agreed = 0
    for at in SAMPLES:
        try:
            a, b = N(slope.subs(letters).subs(v, at), 20), N(f.subs(letters).subs(v, at), 20)
            if not (a.is_number and b.is_number) or a.has(nan, zoo, oo) or b.has(nan, zoo, oo):
                continue
            if abs(im(b)) > 1e-12 or abs(im(a)) > 1e-12:
                if abs(im(b)) < 1e-12:
                    return False
                continue
        except Exception:
            continue
        if abs(a - b) > 1e-8 * max(1, abs(b)):
            return False
        agreed += 1
    return agreed >= 3


RULES = {
    'ConstantRule': ('Integrate a constant', 'The area under a flat line is a rectangle: height times width.'),
    'ConstantTimesRule': ('Take out the constant', 'Stretching a graph vertically stretches the area under it by the same amount.'),
    'PowerRule': ('Power rule, backwards', 'Differentiating lowers the power by one and multiplies by it. Going back, raise the power by one and divide by it.'),
    'AddRule': ('Integrate term by term', 'Areas on top of each other add up.'),
    'URule': ('Substitute', 'The integrand contains a function and, as a factor, its derivative. That is what the chain rule leaves behind, so undo it by naming the inside u.'),
    'PartsRule': ('Integrate by parts', 'This is the product rule read backwards: ∫ u dv = uv − ∫ v du. It trades the integral for another one, which is simpler when u gets simpler by differentiating.'),
    'CyclicPartsRule': ('Integrate by parts until the integral comes back', 'After a few rounds the original integral appears again on the right. Then it can be solved for, like an unknown in an equation.'),
    'SinRule': ('Integral of sine', 'The slope of −cos x is sin x.'),
    'CosRule': ('Integral of cosine', 'The slope of sin x is cos x.'),
    'ExpRule': ('Integral of an exponential', 'eˣ is its own slope, so it is its own antiderivative too.'),
    'ReciprocalRule': ('Integral of 1/x', 'The power rule would divide by 0 here. The function whose slope is 1/x is the logarithm.'),
    'ArctanRule': ('Recognise an arctangent', 'The slope of arctan x is 1/(1 + x²).'),
    'ArcsinRule': ('Recognise an arcsine', 'The slope of arcsin x is 1/√(1 − x²).'),
    'ArcsinhRule': ('Recognise an inverse hyperbolic sine', 'The slope of arsinh x is 1/√(1 + x²).'),
    'RewriteRule': ('Rewrite the integrand', 'The same function in another form, one whose pieces have known antiderivatives.'),
    'TrigSubstitutionRule': ('Substitute an angle', 'Roots such as √(a² − x²) are a side of a right triangle. Naming its angle makes the root disappear.'),
    'CompleteSquareRule': ('Complete the square', 'A quadratic becomes a square plus a number, which is the form that arctangent and logarithm rules expect.'),
    'Sec2Rule': ('Integral of sec²', 'The slope of tan x is sec² x.'),
    'Csc2Rule': ('Integral of csc²', 'The slope of −cot x is csc² x.'),
    'SecTanRule': ('Integral of sec · tan', 'It is the slope of sec x.'),
    'CscCotRule': ('Integral of csc · cot', 'It is minus the slope of csc x.'),
    'SinhRule': ('Integral of a hyperbolic function', 'The slope of cosh x is sinh x.'),
    'CoshRule': ('Integral of a hyperbolic function', 'The slope of sinh x is cosh x.'),
    'ErfRule': ('A new function', 'No combination of ordinary functions has this slope. The area under the bell curve got a name of its own: erf.'),
}


def integral_steps_list(rule, steps):
    name = type(rule).__name__
    if name == 'AlternativeRule':
        return integral_steps_list(rule.alternatives[0], steps)
    if name == 'DontKnowRule':
        return
    if len(steps) >= 14:
        return
    title, why = RULES.get(name, ('Use a known integral', 'This form is in the table of integrals.'))
    v = rule.variable
    whole = Integral(rule.integrand, v)
    math = None
    inner = []
    if name == 'AddRule':
        inner = list(rule.substeps)
        math = equal(tree(whole), join('add', [tree(Integral(r.integrand, v)) for r in inner]))
    elif name == 'ConstantTimesRule':
        inner = [rule.substep]
        math = equal(tree(whole), node('mul', tree(rule.constant), tree(Integral(rule.substep.integrand, v))))
    elif name == 'URule':
        inner = [rule.substep]
        u = rule.u_var
        math = node('and', equal(symbol('u'), rule.u_func), equal(tree(whole), tree(Integral(rule.substep.integrand, u))))
    elif name == 'PartsRule':
        inner = [r for r in (rule.v_step, rule.second_step) if r is not None]
        math = node('and', equal(symbol('u'), rule.u), {'op': 'relation', 'compares': ['='], 'args': [var('dv'), node('mul', tree(rule.dv), var('d' + v.name))]})
    elif name == 'CyclicPartsRule':
        math = equal(whole, simplify_small(rule.eval()))
    elif name in ('RewriteRule', 'CompleteSquareRule'):
        inner = [rule.substep]
        math = equal(tree(whole), tree(Integral(rule.rewritten, v)))
    elif name == 'TrigSubstitutionRule':
        inner = [rule.substep]
        math = equal(v, rule.func)
    else:
        math = equal(whole, rule.eval())
    steps.append(step(title, why, math))
    for each in inner:
        integral_steps_list(each, steps)


def rename_dummies(x):
    """Substitutions inside substitutions use letters such as _u. Give them plain names."""
    if isinstance(x, dict):
        if x.get('op') == 'var' or x.get('op') in ('integral', 'derivative'):
            x = {**x, 'name': x['name'].lstrip('_')}
        return {k: [rename_dummies(a) for a in value] if k == 'args' else rename_dummies(value) if isinstance(value, dict) else value for k, value in x.items()}
    return x


def antiderivative(f, v):
    steps = []
    answer = None
    try:
        rule = mi.integral_steps(f, v)
        if not rule.contains_dont_know():
            answer = rule.eval()
            integral_steps_list(rule, steps)
    except Exception:
        answer, steps = None, []
    if answer is None or answer.has(Integral):
        steps = []
        answer = integrate(f, v)
    if answer.has(Integral):
        return None, []
    forms = []
    if answer.is_polynomial(v):
        return expand(answer), [{**s, 'math': rename_dummies(s['math'])} for s in steps]
    if answer.has(floor):  # added only to join pieces that are each right by themselves
        answer = answer.replace(floor, lambda inside: S.Zero)
    for candidate in (answer, simplify(answer) if count_ops(answer) < 150 else answer, factor_terms(answer)):
        candidate = candidate.as_independent(v, as_Add=True)[1]
        covered = absolute_logs(candidate, v, f)
        for form in (covered, candidate):
            if confirms(form, f, v):
                forms.append(form)
                break
    if not forms:
        return None, []
    return min(forms, key=size), [{**s, 'math': rename_dummies(s['math'])} for s in steps]


def interior_breaks(f, v, a, b):
    """Places between the limits where f grows without bound."""
    if not (a.is_comparable and b.is_comparable) or f.free_symbols - {v}:
        return []
    low, high = min(a, b), max(a, b)
    try:
        found = singularities(f, v, Interval(low, high))
        if not isinstance(found, FiniteSet):
            found = Intersection(found, Interval(low, high))
        return [p for p in found if low < p < high] if isinstance(found, FiniteSet) else []
    except Exception:
        return []


def do_integrate(f, v, limits):
    if limits is None:
        answer, steps = antiderivative(f, v)
        if answer is None:
            raise Trouble('No antiderivative in ordinary functions was found. Many integrals have none. Give limits, and the area is worked out as a number.')
        steps.append(step('Add a constant', 'Moving a graph up or down does not change its slope, so every antiderivative comes with a free constant C.', None))
        steps.append(step('Check', 'Its derivative was compared with the integrand at several points, and they agree.', None))
        return node('add', tree(answer), var('C')), steps, {'plain': tree(answer)}
    a, b = limits
    whole = Integral(f, (v, a, b))
    answer, steps, extra = None, [], {}
    primitive, found = antiderivative(f, v)
    breaks = interior_breaks(f, v, a, b)
    if primitive is not None:
        for p in breaks:
            if any(limit(primitive, v, p, side).is_infinite for side in '+-'):
                return {'op': 'text', 'text': 'Diverges'}, [step('Look for places without a value', f'The integrand has no value at {v} = {p}, and the area beside that place is infinite. So the whole has no value, even where a positive and a negative part seem to cancel.', equal(v, p))], {}
    numeric = None
    if not f.free_symbols - {v} and not (a.free_symbols or b.free_symbols):
        try:
            numeric = N(whole, 15)
            numeric = numeric if numeric.is_number and numeric.is_real and abs(numeric) < 1e60 else None
        except Exception:
            numeric = None
    if primitive is not None:
        ends = []
        for end, side in ((b, '-' if a.is_comparable and b.is_comparable and b > a else '+'), (a, '+' if a.is_comparable and b.is_comparable and b > a else '-')):
            try:
                value = primitive.subs(v, end) if end.is_finite else limit(primitive, v, end)
                if value.has(nan, zoo) or value.is_infinite:
                    value = limit(primitive, v, end, side)
            except Exception:
                value = nan
            ends.append(value)
        if any(isinstance(e, AccumBounds) for e in ends):
            return {'op': 'text', 'text': 'Diverges'}, [step('The area never settles', 'It keeps swinging back and forth as the interval grows, so there is no number that it approaches.', None)], {}
        value = simplify(ends[0] - ends[1]) if not any(e.has(nan, zoo) for e in ends) else nan
        # The antiderivative may jump inside the interval; then only the numeric check tells.
        if value.is_finite is not False and not value.has(nan, zoo, AccumBounds) and (numeric is None or abs(N(value) - numeric) < 1e-7 * max(1, abs(numeric))):
            answer = value
            steps = found + [step('Put in the limits', 'The antiderivative F collects area as it moves right. The area between a and b is what F gained on the way: F(b) − F(a).',
                                  equal(tree(whole), node('sub', tree(ends[0]), tree(ends[1])), tree(value)))]
    if answer is None:
        try:
            exact = integrate(f, (v, a, b))
        except Exception:
            exact = whole
        if exact.has(Integral, nan, zoo) or isinstance(exact, Piecewise):
            exact = None
        if exact is not None and exact.is_infinite:
            return {'op': 'text', 'text': 'Diverges'}, [step('The area is infinite', 'The region does not shrink fast enough, so adding more of it never settles on a number.', equal(whole, exact))], {}
        if exact is not None and (numeric is None or abs(N(exact) - numeric) < 1e-7 * max(1, abs(numeric))):
            answer = simplify(exact)
        elif numeric is not None:
            return tree(N(numeric, 10)), [step('Add up thin strips', 'No formula was found, so the area was cut into thin strips under curves that follow the graph closely, and added up.', None)], {'approximate': True}
        else:
            raise Trouble('This integral could not be worked out. It may be infinite.')
    return answer, steps, extra


# ---- Limits -------------------------------------------------------------------------------------------------------------

def do_limit(f, v, at):
    steps = []
    direct = f.subs(v, at) if at.is_finite else nan
    if not direct.has(nan, zoo, oo):
        steps.append(step('Put the number in', 'The function is continuous here, so its limit is simply its value.', equal(Limit(f, v, at, '+-'), direct)))
        return simplify(direct), steps
    top, bottom = fraction(together(f))
    if at.is_finite and top.subs(v, at) == 0 and bottom.subs(v, at) == 0:
        steps.append(step('Both parts go to 0', '0/0 says nothing by itself: what matters is which part gets there faster. Near the point each part looks like its tangent line, so compare the slopes (l’Hôpital).',
                          equal(tree(Limit(f, v, at, '+-')), tree(Limit(diff(top, v) / diff(bottom, v), v, at, '+-')))))
    if at.is_finite:
        right, left = limit(f, v, at, '+'), limit(f, v, at, '-')
        if right != left:
            steps.append(step('Compare both sides', 'A limit exists only when both directions lead to the same number.', None))
            return {'op': 'text', 'text': 'No limit: the two sides differ'}, steps + [step('From the right', '', tree(right)), step('From the left', '', tree(left))]
        return right, steps
    steps.append(step('Look at the fastest growing parts', 'Far out only the terms that grow fastest matter. The others become a vanishing share.', None))
    return limit(f, v, at), steps


# ---- The one way in -----------------------------------------------------------------------------------------------------

def run(text):
    problem = json.loads(text)
    try:
        return json.dumps({'ok': True, **answer_problem(problem)})
    except Trouble as error:
        return json.dumps({'ok': False, 'message': str(error)})
    except RecursionError:
        return json.dumps({'ok': False, 'message': 'This is too complicated to work out here.'})
    except Exception as error:
        return json.dumps({'ok': False, 'message': 'This could not be worked out.', 'detail': type(error).__name__ + ': ' + str(error)[:300]})


def answer_problem(problem):
    kind = problem['do']
    v = symbol(problem['variable']) if problem.get('variable') else None
    extra = {}
    if kind == 'solve':
        relations = problem['relations']
        built = [[build(s) for s in r['sides']] for r in relations]
        if len(relations) > 1:
            letters = [symbol(n) for n in problem['variables']]
            answer, steps, extra = do_system(built, letters)
        elif all(c == '=' for c in relations[0]['compares']):
            answer, steps, extra = do_solve(built[0], v)
        else:
            answer, steps = do_inequality(built[0], relations[0]['compares'], v)
    else:
        x = build(problem['tree'])
        if x.has(nan, zoo):
            raise Trouble('This has no value: it divides by zero somewhere.')
        if kind == 'simplify':
            answer, steps = do_simplify(x, problem['tree'])
        elif kind == 'expand':
            answer, steps = do_expand(x)
        elif kind == 'factor':
            answer, steps = do_factor(x)
        elif kind == 'diff':
            answer, steps = do_diff(x, v, problem.get('order', 1))
        elif kind == 'integrate':
            limits = [build(t) for t in problem['limits']] if problem.get('limits') else None
            answer, steps, extra = do_integrate(x, v, limits)
        elif kind == 'limit':
            answer, steps = do_limit(x, v, build(problem['at']))
        else:
            raise Trouble('Unknown operation.')
    value = None if isinstance(answer, dict) else decimal(answer)
    return {'answer': tree(answer), 'steps': steps, 'decimal': value, **extra}
