import { motion } from 'framer-motion';
import { Badge } from '@/components/ui/badge';
import { DocsSidebar, type SidebarSection } from '@/components/layout';
import { IDEWindow } from '@/components/code';
import { Wrench, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';

const sidebarSections: SidebarSection[] = [
  {
    title: 'Overview',
    items: [
      { name: 'How It Works', href: '#how-it-works' },
      { name: 'Fix Types', href: '#fix-types' },
    ],
  },
  {
    title: 'Memoization',
    items: [
      { name: 'React.memo', href: '#react-memo' },
      { name: 'useMemo', href: '#use-memo' },
      { name: 'useCallback', href: '#use-callback' },
    ],
  },
  {
    title: 'Structure',
    items: [
      { name: 'Context Splitting', href: '#context-split' },
      { name: 'State Colocation', href: '#state-colocation' },
      { name: 'Component Extraction', href: '#component-extraction' },
    ],
  },
];

// The six built-in rules (src/core/fix.ts) and the FixType each one produces
const fixTypes = [
  { name: 'React.memo', rule: 'unnecessary-rerenders-memo', desc: 'Wrap the component with React.memo' },
  { name: 'useMemo', rule: 'expensive-computation-memo', desc: 'Memoize expensive computations' },
  { name: 'useCallback', rule: 'function-prop-stability', desc: 'Stabilize function props' },
  { name: 'context-split', rule: 'context-over-subscription', desc: 'Split a context by update frequency' },
  { name: 'state-colocation', rule: 'state-too-high', desc: 'Move state closer to where it is used' },
  { name: 'component-extraction', rule: 'extract-heavy-child', desc: 'Extract fast-updating parts into their own component' },
];

const codeExamples = {
  memoBefore: `function ProductCard({ product, onAddToCart }) {
  // Re-renders on EVERY parent render
  return (
    <div className="product-card">
      <img src={product.image} alt={product.name} />
      <h3>{product.name}</h3>
      <p>\${product.price}</p>
      <button onClick={() => onAddToCart(product)}>
        Add to Cart
      </button>
    </div>
  );
}`,
  memoAfter: `import { memo } from 'react';

const ProductCard = memo(function ProductCard({
  product,
  onAddToCart
}) {
  // Only re-renders when props change
  return (
    <div className="product-card">
      <img src={product.image} alt={product.name} />
      <h3>{product.name}</h3>
      <p>\${product.price}</p>
      <button onClick={() => onAddToCart(product)}>
        Add to Cart
      </button>
    </div>
  );
});`,
  useMemoBefore: `function ProductList({ products, filter }) {
  // Runs on EVERY render
  const filteredProducts = products
    .filter(p => p.category === filter)
    .sort((a, b) => a.price - b.price);

  return (
    <ul>
      {filteredProducts.map(p => (
        <ProductCard key={p.id} product={p} />
      ))}
    </ul>
  );
}`,
  useMemoAfter: `import { useMemo } from 'react';

function ProductList({ products, filter }) {
  // Only runs when products or filter changes
  const filteredProducts = useMemo(() => {
    return products
      .filter(p => p.category === filter)
      .sort((a, b) => a.price - b.price);
  }, [products, filter]);

  return (
    <ul>
      {filteredProducts.map(p => (
        <ProductCard key={p.id} product={p} />
      ))}
    </ul>
  );
}`,
  useCallbackBefore: `import { useState } from 'react';

function ShoppingCart({ items }) {
  const [cart, setCart] = useState([]);

  // New function on EVERY render
  const handleAddToCart = (item) => {
    setCart([...cart, item]);
  };

  return (
    <ProductList
      items={items}
      onAddToCart={handleAddToCart}
    />
  );
}`,
  useCallbackAfter: `import { useState, useCallback } from 'react';

function ShoppingCart({ items }) {
  const [cart, setCart] = useState([]);

  // Same function reference
  const handleAddToCart = useCallback((item) => {
    setCart(prev => [...prev, item]);
  }, []);

  return (
    <ProductList
      items={items}
      onAddToCart={handleAddToCart}
    />
  );
}`,
  contextBefore: `import { createContext, useContext, useState } from 'react';

const AppContext = createContext(null);

function AppProvider({ children }) {
  const [user, setUser] = useState(null);
  const [theme, setTheme] = useState('dark');
  // Every consumer re-renders when user OR theme changes
  return (
    <AppContext.Provider value={{ user, setUser, theme, setTheme }}>
      {children}
    </AppContext.Provider>
  );
}

function ThemeToggle() {
  const { theme, setTheme } = useContext(AppContext);
  return <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme}</button>;
}`,
  contextAfter: `import { createContext, useContext, useMemo, useState } from 'react';

const UserContext = createContext(null);
const ThemeContext = createContext(null);

function AppProvider({ children }) {
  const [user, setUser] = useState(null);
  const [theme, setTheme] = useState('dark');
  const userValue = useMemo(() => ({ user, setUser }), [user]);
  const themeValue = useMemo(() => ({ theme, setTheme }), [theme]);
  return (
    <UserContext.Provider value={userValue}>
      <ThemeContext.Provider value={themeValue}>{children}</ThemeContext.Provider>
    </UserContext.Provider>
  );
}

function ThemeToggle() {
  // Only re-renders when the theme changes
  const { theme, setTheme } = useContext(ThemeContext);
  return <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme}</button>;
}`,
  stateBefore: `import { useState } from 'react';

function Page({ products }) {
  // Typing re-renders the whole page, including ProductGrid
  const [query, setQuery] = useState('');
  return (
    <main>
      <input value={query} onChange={(e) => setQuery(e.target.value)} />
      <ProductGrid products={products} />
    </main>
  );
}`,
  stateAfter: `import { useState } from 'react';

function SearchBox() {
  // The state lives where it is used
  const [query, setQuery] = useState('');
  return <input value={query} onChange={(e) => setQuery(e.target.value)} />;
}

function Page({ products }) {
  return (
    <main>
      <SearchBox />
      <ProductGrid products={products} />
    </main>
  );
}`,
  extractBefore: `import { useEffect, useState } from 'react';

function Dashboard({ rows }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  // The expensive table re-renders every second with the clock
  return (
    <section>
      <p>{new Date(now).toLocaleTimeString()}</p>
      <BigTable rows={rows} />
    </section>
  );
}`,
  extractAfter: `import { useEffect, useState } from 'react';

function Clock() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return <p>{new Date(now).toLocaleTimeString()}</p>;
}

function Dashboard({ rows }) {
  // Only Clock updates every second
  return (
    <section>
      <Clock />
      <BigTable rows={rows} />
    </section>
  );
}`,
};

interface FixSectionProps {
  id: string;
  title: string;
  rule: string;
  description: string;
  when: string[];
  beforeCode: string;
  afterCode: string;
  note?: { type: 'info' | 'warning' | 'error'; text: string };
}

function FixSection({ id, title, rule, description, when, beforeCode, afterCode, note }: FixSectionProps) {
  return (
    <section id={id} className="mb-16 scroll-mt-20">
      <h2 className="text-2xl font-bold mb-4 flex items-center gap-3">
        <Badge variant="secondary" className="font-mono">{rule}</Badge>
        {title}
      </h2>
      <p className="text-muted-foreground mb-6">{description}</p>

      <div className="p-4 rounded-lg bg-card border border-border mb-6">
        <h4 className="text-sm font-semibold mb-2">When ReactCheck suggests this:</h4>
        <ul className="space-y-1">
          {when.map((item, i) => (
            <li key={i} className="text-sm text-muted-foreground flex items-start gap-2">
              <span className="text-primary">•</span>
              {item}
            </li>
          ))}
        </ul>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <Badge variant="critical">Before</Badge>
          </div>
          <IDEWindow
            files={[{ name: 'Component.jsx', language: 'jsx', code: beforeCode }]}
            title="VS Code"
            highlightLines={[1, 2]}
          />
        </div>
        <div>
          <div className="flex items-center gap-2 mb-2">
            <Badge variant="healthy">After</Badge>
          </div>
          <IDEWindow
            files={[{ name: 'Component.jsx', language: 'jsx', code: afterCode }]}
            title="VS Code"
            highlightLines={[1, 3]}
          />
        </div>
      </div>

      {note && (
        <div className={`mt-4 p-4 rounded-lg border ${
          note.type === 'error' ? 'bg-critical/10 border-critical/20' :
          note.type === 'warning' ? 'bg-warning/10 border-warning/20' :
          'bg-primary/10 border-primary/20'
        }`}>
          <p className={`text-sm ${
            note.type === 'error' ? 'text-critical' :
            note.type === 'warning' ? 'text-warning' :
            'text-primary'
          }`}>
            <strong>{note.type === 'error' ? 'Warning:' : note.type === 'warning' ? 'Note:' : 'Tip:'}</strong> {note.text}
          </p>
        </div>
      )}
    </section>
  );
}

export function FixesPage() {
  return (
    <div className="pt-16">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="flex gap-12">
          <DocsSidebar sections={sidebarSections} className="hidden lg:block" />

          <div className="flex-1 min-w-0 max-w-4xl">
            {/* Header */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="mb-12"
            >
              <Badge variant="secondary" className="mb-4">
                <Wrench className="w-3 h-3 mr-1" />
                Fix Suggestions
              </Badge>
              <h1 className="text-4xl font-bold mb-4">Performance Fixes</h1>
              <p className="text-xl text-muted-foreground">
                Six rules turn per-component render statistics into suggestions. Each suggestion names the component, the issue, the likely cause and the fix type, with a before/after code template for the pattern. The examples below show the patterns in typical code.
              </p>
            </motion.div>

            {/* How It Works */}
            <section id="how-it-works" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">How Detection Works</h2>
              <div className="p-6 rounded-lg bg-card border border-border">
                <ol className="space-y-3">
                  {[
                    'For every component ReactCheck counts renders, unnecessary renders (props and state unchanged) and render time, and remembers whether props or state ever changed.',
                    'After each batch of renders the rules below check those statistics; a rule fires once its conditions are met.',
                    'A suggestion has the severity of its component (info while the component is still healthy). Set a rule to "off" in the config to silence it.',
                    'Run the CLI with --fix, press f in the TUI, or read suggestions from the HTML/JSON/Markdown reports and Scanner.getSuggestions().',
                  ].map((step, i) => (
                    <li key={i} className="flex items-start gap-3">
                      <span className="flex-shrink-0 w-6 h-6 rounded-full bg-primary/10 text-primary text-sm flex items-center justify-center font-medium">
                        {i + 1}
                      </span>
                      <span className="text-muted-foreground">{step}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </section>

            {/* Fix Types Overview */}
            <section id="fix-types" className="mb-16 scroll-mt-20">
              <h2 className="text-2xl font-bold mb-4">Fix Types Overview</h2>
              <div className="space-y-2">
                {fixTypes.map((fix) => (
                  <div key={fix.name} className="flex flex-wrap items-center justify-between gap-2 p-4 rounded-lg bg-card border border-border">
                    <div className="flex items-center gap-3">
                      <code className="text-primary font-mono">{fix.name}</code>
                      <span className="text-muted-foreground">{fix.desc}</span>
                    </div>
                    <Badge variant="secondary" className="font-mono">{fix.rule}</Badge>
                  </div>
                ))}
              </div>
            </section>

            {/* React.memo */}
            <FixSection
              id="react-memo"
              title="React.memo"
              rule="unnecessary-rerenders-memo"
              description="Prevents re-renders when props haven't changed. Most effective for components that receive stable props but have parents that re-render frequently."
              when={[
                'At least 10 renders',
                'At least half of them unnecessary (props and state unchanged)',
                'Its props never changed during the scan',
              ]}
              beforeCode={codeExamples.memoBefore}
              afterCode={codeExamples.memoAfter}
              note={{
                type: 'warning',
                text: 'React.memo only does a shallow comparison. For objects/arrays, ensure they\'re memoized or use a custom comparison function.',
              }}
            />

            {/* useMemo */}
            <FixSection
              id="use-memo"
              title="useMemo"
              rule="expensive-computation-memo"
              description="Memoizes expensive computations so they only re-run when dependencies change, e.g. data transformations, filtering and sorting."
              when={[
                'At least 5 renders',
                'Average render time above 16 ms (one frame); the suggestion is critical above 50 ms',
              ]}
              beforeCode={codeExamples.useMemoBefore}
              afterCode={codeExamples.useMemoAfter}
            />

            {/* useCallback */}
            <FixSection
              id="use-callback"
              title="useCallback"
              rule="function-prop-stability"
              description="Memoizes callback functions so memoized children do not re-render because a new function was passed as a prop."
              when={[
                'At least 15 renders',
                'Its props changed at least once (for example a new inline function)',
              ]}
              beforeCode={codeExamples.useCallbackBefore}
              afterCode={codeExamples.useCallbackAfter}
              note={{
                type: 'info',
                text: 'Use the functional update form setCart(prev => ...) to avoid adding state to dependencies.',
              }}
            />

            {/* Context Splitting */}
            <FixSection
              id="context-split"
              title="Context Splitting"
              rule="context-over-subscription"
              description="Split a large context so components only subscribe to the values they use, and memoize provider values."
              when={[
                'At least 20 renders',
                'More than 70% of them unnecessary',
                'Neither props nor state ever changed (typical for context consumers)',
              ]}
              beforeCode={codeExamples.contextBefore}
              afterCode={codeExamples.contextAfter}
            />

            {/* State Colocation */}
            <FixSection
              id="state-colocation"
              title="State Colocation"
              rule="state-too-high"
              description="Move state down to the component that uses it, so updates re-render a smaller subtree."
              when={[
                'At least 30 renders',
                'Its state changed during the scan',
                'It is part of a render chain of at least 3 components',
              ]}
              beforeCode={codeExamples.stateBefore}
              afterCode={codeExamples.stateAfter}
              note={{
                type: 'warning',
                text: 'This rule needs render-chain data. Browser scans report each component\'s parent, so chains and this rule work in CLI scans and quickScan(); when you feed renders yourself, pass the parent to Scanner.addRender(render, parent).',
              }}
            />

            {/* Component Extraction */}
            <FixSection
              id="component-extraction"
              title="Component Extraction"
              rule="extract-heavy-child"
              description="Extract the part that updates often into its own component so the expensive part does not re-render with it."
              when={[
                'At least 50 renders',
                'Average render time above 5 ms',
              ]}
              beforeCode={codeExamples.extractBefore}
              afterCode={codeExamples.extractAfter}
            />

            {/* Navigation */}
            <div className="flex justify-between items-center pt-8 border-t border-border">
              <Link to="/api" className="text-primary hover:underline flex items-center gap-1">
                ← API Reference
              </Link>
              <Link to="/examples" className="text-primary hover:underline flex items-center gap-1">
                Examples <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
