import { memo } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { TerminalWindow, IDEWindow } from '@/components/code';
import type { LucideIcon } from 'lucide-react';
import {
  ArrowRight,
  Search,
  Wrench,
  BarChart3,
  Terminal,
  GitBranch,
  CheckCircle2,
  Sparkles,
  Code2,
  Cpu,
  Eye,
  Globe,
} from 'lucide-react';

// Memoized feature card to prevent unnecessary re-renders
interface FeatureCardProps {
  icon: LucideIcon;
  title: string;
  description: string;
  index: number;
}

const FeatureCard = memo(function FeatureCard({ icon: Icon, title, description, index }: FeatureCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ delay: index * 0.1 }}
      className="p-6 rounded-xl bg-card border border-border hover:border-primary/50 transition-colors group"
    >
      <div className="w-12 h-12 rounded-lg bg-primary/10 flex items-center justify-center mb-4 group-hover:bg-primary/20 transition-colors">
        <Icon className="w-6 h-6 text-primary" />
      </div>
      <h3 className="text-lg font-semibold mb-2">{title}</h3>
      <p className="text-muted-foreground">{description}</p>
    </motion.div>
  );
});

// Memoized step card
interface StepCardProps {
  step: string;
  title: string;
  description: string;
  code: string;
  index: number;
}

const StepCard = memo(function StepCard({ step, title, description, code, index }: StepCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ delay: index * 0.1 }}
      className="relative"
    >
      <div className="text-6xl font-bold text-primary/10 absolute -top-4 -left-2">
        {step}
      </div>
      <div className="relative pt-8">
        <h3 className="text-xl font-semibold mb-3">{title}</h3>
        <p className="text-muted-foreground mb-4">{description}</p>
        <code className="block px-4 py-2 bg-card rounded-lg text-sm font-mono text-primary border border-border">
          {code}
        </code>
      </div>
    </motion.div>
  );
});

const terminalLines = [
  { type: 'command' as const, text: 'npx @oxog/react-check localhost:3000' },
  { type: 'empty' as const, text: '' },
  { type: 'output' as const, text: '╭─ <span style="color: #3b82f6;">ReactCheck</span> ──────────────────────────────────────────' },
  { type: 'output' as const, text: '│⠦ Scanning  Target: http://localhost:3000  Duration: 4.0s' },
  { type: 'output' as const, text: '│FPS: 60 FPS  Components: 7  Renders: 309' },
  { type: 'output' as const, text: '├────────────────────────────────────────────────────────' },
  { type: 'output' as const, text: '│<span style="color: #ef4444;">🔴 Critical: 2</span>  <span style="color: #eab308;">🟡 Warning: 2</span>  <span style="color: #22c55e;">🟢 Healthy: 3</span>' },
  { type: 'output' as const, text: '│' },
  { type: 'output' as const, text: '│▶ 🔴 ProductCard <span style="color: #ef4444;">[183 renders]</span>' },
  { type: 'output' as const, text: '│  🔴 ProductList <span style="color: #ef4444;">[61 renders]</span>' },
  { type: 'output' as const, text: '│  🟡 SearchBox <span style="color: #eab308;">[31 renders]</span>' },
  { type: 'output' as const, text: '│  🟡 SearchInput <span style="color: #eab308;">[31 renders]</span>' },
  { type: 'output' as const, text: '│  🟢 App <span style="color: #22c55e;">[1 renders]</span>' },
  { type: 'output' as const, text: '│  🟢 Header <span style="color: #22c55e;">[1 renders]</span>' },
  { type: 'output' as const, text: '│  🟢 Footer <span style="color: #22c55e;">[1 renders]</span>' },
  { type: 'output' as const, text: '├────────────────────────────────────────────────────────' },
  { type: 'output' as const, text: '│[j/k] Navigate  [Enter] Details  [f] Fix  [c] Chain  [o]' },
  { type: 'output' as const, text: '╰────────────────────────────────────────────────────────' },
];

const features = [
  {
    icon: Eye,
    title: 'Real-time Monitoring',
    description: 'Watch component renders as they happen with an interactive TUI dashboard.',
  },
  {
    icon: Globe,
    title: 'WebUI Dashboard',
    description: 'Real-time web dashboard with live updates. Use --webui to open in your browser.',
  },
  {
    icon: Search,
    title: 'Unnecessary Renders',
    description: 'Each render is compared with the previous committed fiber, so renders where neither props nor state changed are flagged.',
  },
  {
    icon: Wrench,
    title: 'Fix Suggestions',
    description: 'Six rules suggest React.memo, useMemo, useCallback, context splitting, state colocation or component extraction, with before/after code.',
  },
  {
    icon: Cpu,
    title: 'No Code Changes',
    description: 'Hooks into React through the DevTools global hook. Works with React 16.8+ development and production builds.',
  },
  {
    icon: BarChart3,
    title: 'CI/CD Ready',
    description: 'Writes HTML, JSON and Markdown reports and exits with code 1 when critical issues are found.',
  },
  {
    icon: Code2,
    title: 'Programmatic API',
    description: 'Integrate into your test suite and build tools with the Node.js API.',
  },
];

const beforeAfterCode = {
  before: `function ProductCard({ product, onAddToCart }) {
  // Re-renders on EVERY parent render
  return (
    <div className="product-card">
      <img src={product.image} />
      <h3>{product.name}</h3>
      <p>\${product.price}</p>
      <button onClick={() => onAddToCart(product)}>
        Add to Cart
      </button>
    </div>
  );
}`,
  after: `import { memo } from 'react';

const ProductCard = memo(function ProductCard({
  product,
  onAddToCart
}) {
  // Skips re-renders while props are shallow-equal
  // (pass a stable onAddToCart, e.g. from useCallback)
  return (
    <div className="product-card">
      <img src={product.image} />
      <h3>{product.name}</h3>
      <p>\${product.price}</p>
      <button onClick={() => onAddToCart(product)}>
        Add to Cart
      </button>
    </div>
  );
});`,
};

const steps = [
  {
    step: '01',
    title: 'Scan',
    description: 'Point ReactCheck at your app and interact normally. It monitors every component render.',
    code: 'npx @oxog/react-check localhost:3000',
  },
  {
    step: '02',
    title: 'Diagnose',
    description: 'See which components re-render excessively and understand the render chains.',
    code: '🔴 ProductCard [183 renders]',
  },
  {
    step: '03',
    title: 'Fix',
    description: 'Run with --fix (or press f in the TUI) to see which fix applies and a before/after code template.',
    code: 'export default memo(ProductCard);',
  },
];

// Memoize beforeAfterCode files to prevent object recreation
const beforeFiles = [{ name: 'ProductCard.jsx', language: 'jsx', code: beforeAfterCode.before }];
const afterFiles = [{ name: 'ProductCard.jsx', language: 'jsx', code: beforeAfterCode.after }];

export const HomePage = memo(function HomePage() {
  return (
    <div className="overflow-hidden">
      {/* Hero Section */}
      <section className="relative min-h-screen flex items-center justify-center pt-16">
        {/* Background grid */}
        <div className="absolute inset-0 grid-pattern opacity-30" />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-background" />

        {/* Glow effects */}
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-primary/20 rounded-full blur-[128px]" />
        <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-purple-500/20 rounded-full blur-[128px]" />

        <div className="container mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="grid lg:grid-cols-2 gap-12 items-center">
            {/* Left side - Text */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
            >
              <Badge variant="secondary" className="mb-4">
                <Sparkles className="w-3 h-3 mr-1" />
                No runtime dependencies • MIT License
              </Badge>

              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold mb-6 leading-tight">
                Find and fix{' '}
                <span className="gradient-text">React performance</span>{' '}
                issues
              </h1>

              <p className="text-xl text-muted-foreground mb-8 max-w-lg">
                Scan any React app, detect unnecessary re-renders, and get fix suggestions with before/after code.
              </p>

              <div className="flex flex-col sm:flex-row gap-4 mb-8">
                <Link to="/docs">
                  <Button size="lg" className="w-full sm:w-auto">
                    Get Started
                    <ArrowRight className="w-4 h-4 ml-2" />
                  </Button>
                </Link>
                <Button
                  variant="outline"
                  size="lg"
                  className="w-full sm:w-auto"
                  onClick={() => {
                    navigator.clipboard.writeText('npx @oxog/react-check localhost:3000');
                  }}
                >
                  <Terminal className="w-4 h-4 mr-2" />
                  npx @oxog/react-check
                </Button>
              </div>

              <div className="flex items-center gap-6 text-sm text-muted-foreground">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-healthy" />
                  No config needed
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-healthy" />
                  Any React 16.8+ app
                </div>
              </div>
            </motion.div>

            {/* Right side - Terminal */}
            <motion.div
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.5, delay: 0.2 }}
            >
              <TerminalWindow
                lines={terminalLines}
                title="Terminal — ReactCheck"
                autoPlay={true}
                loop={false}
                typingSpeed={25}
                className="shadow-2xl glow-primary"
              />
            </motion.div>
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section className="py-24 bg-card/50">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="text-center mb-16"
          >
            <Badge variant="secondary" className="mb-4">Features</Badge>
            <h2 className="text-3xl sm:text-4xl font-bold mb-4">
              Everything you need to optimize React
            </h2>
            <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
              From detection to fix, ReactCheck gives you the complete toolkit for React performance optimization.
            </p>
          </motion.div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {features.map((feature, index) => (
              <FeatureCard
                key={feature.title}
                icon={feature.icon}
                title={feature.title}
                description={feature.description}
                index={index}
              />
            ))}
          </div>
        </div>
      </section>

      {/* How it Works Section */}
      <section className="py-24">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="text-center mb-16"
          >
            <Badge variant="secondary" className="mb-4">How it Works</Badge>
            <h2 className="text-3xl sm:text-4xl font-bold mb-4">
              Three steps to faster React
            </h2>
          </motion.div>

          <div className="grid md:grid-cols-3 gap-8">
            {steps.map((item, index) => (
              <StepCard
                key={item.step}
                step={item.step}
                title={item.title}
                description={item.description}
                code={item.code}
                index={index}
              />
            ))}
          </div>
        </div>
      </section>

      {/* Before/After Code Section */}
      <section className="py-24 bg-card/50">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="text-center mb-16"
          >
            <Badge variant="secondary" className="mb-4">Fix Suggestions</Badge>
            <h2 className="text-3xl sm:text-4xl font-bold mb-4">
              From problem to solution in seconds
            </h2>
            <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
              Every suggestion names the component, the likely cause and the pattern to apply, with a before/after code template.
            </p>
          </motion.div>

          <div className="grid lg:grid-cols-2 gap-6">
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
            >
              <div className="flex items-center gap-2 mb-3">
                <Badge variant="critical">Before</Badge>
                <span className="text-sm text-muted-foreground">Re-renders whenever its parent does</span>
              </div>
              <IDEWindow
                files={beforeFiles}
                title="VS Code — ProductCard.jsx"
                highlightLines={[1, 2]}
              />
            </motion.div>

            <motion.div
              initial={{ opacity: 0, x: 20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ delay: 0.1 }}
            >
              <div className="flex items-center gap-2 mb-3">
                <Badge variant="healthy">After</Badge>
                <span className="text-sm text-muted-foreground">Skips renders while its props are equal</span>
              </div>
              <IDEWindow
                files={afterFiles}
                title="VS Code — ProductCard.jsx"
                highlightLines={[1, 3]}
              />
            </motion.div>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-24 bg-card/50">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="max-w-3xl mx-auto text-center"
          >
            <h2 className="text-3xl sm:text-4xl font-bold mb-4">
              Ready to speed up your React app?
            </h2>
            <p className="text-muted-foreground text-lg mb-8">
              Point it at your dev server. No signup, no code changes.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Link to="/docs">
                <Button size="lg">
                  Get Started
                  <ArrowRight className="w-4 h-4 ml-2" />
                </Button>
              </Link>
              <a
                href="https://github.com/ersinkoc/ReactCheck"
                target="_blank"
                rel="noopener noreferrer"
              >
                <Button variant="outline" size="lg">
                  <GitBranch className="w-4 h-4 mr-2" />
                  View on GitHub
                </Button>
              </a>
            </div>
          </motion.div>
        </div>
      </section>
    </div>
  );
});
