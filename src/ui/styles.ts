/**
 * Side-effect stylesheet bundle for the composition root: `import "./ui/styles";` once at boot.
 * Vite extracts these into hashed CSS files, which satisfies the strict `style-src 'self'` CSP.
 */
import "./tokens.css";
import "./base.css";
import "./layout.css";
import "./components.css";
