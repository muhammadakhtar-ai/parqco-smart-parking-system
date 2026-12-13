import { Link } from 'react-router-dom';
import Logo from './Logo.jsx';
import { Linkedin, Github, Mail } from 'lucide-react';

// Site footer. Styling lives in styles/global.css (.footer classes) so the
// footer always matches the rest of the system. Every link below is a real
// route in App.jsx.

export default function Footer() {
  return (
    <footer className="footer">
      <div className="container footer__inner">
        <div>
          <Logo light />
          <p className="footer__text">
            Live bay availability, reservations and occupancy forecasts for
            universities, malls, hospitals and city car parks.
          </p>
          <p className="footer__contact">
            <a href="mailto:akhtardhandla@gmail.com">akhtardhandla@gmail.com</a>
          </p>
          <div className="footer__social">
            <a
              href="https://www.linkedin.com/in/ai-engineer-muhammad-akhtar"
              target="_blank"
              rel="noreferrer"
              aria-label="PARQCO on LinkedIn"
            >
              <Linkedin size={16} />
            </a>
            <a
              href="https://github.com/muhammadakhtar-ai"
              target="_blank"
              rel="noreferrer"
              aria-label="PARQCO on GitHub"
            >
              <Github size={16} />
            </a>
            <a
              href="https://wa.me/923166379724"
              target="_blank"
              rel="noreferrer"
              aria-label="PARQCO on WhatsApp"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" /></svg>
            </a>
            <a href="mailto:akhtardhandla@gmail.com" aria-label="Email PARQCO">
              <Mail size={16} />
            </a>
          </div>
        </div>

        <nav aria-label="Product">
          <div className="footer__heading">Product</div>
          <div className="footer__links">
            <Link to="/dashboard">Live bay map</Link>
            <Link to="/book">Book a bay</Link>
            <Link to="/bookings">My bookings</Link>
            <Link to="/predictions">Occupancy forecast</Link>
            <Link to="/location">Parking location</Link>
          </div>
        </nav>

        <div>
          <div className="footer__heading">System</div>
          <div className="footer__links">
            <span>Live sensor updates</span>
            <span>PDF parking slip</span>
            <span>Next Free &amp; overflow</span>
            <span>Admin control panel</span>
          </div>
        </div>

        <nav aria-label="Account">
          <div className="footer__heading">Account</div>
          <div className="footer__links">
            <Link to="/register">Create account</Link>
            <Link to="/login">Sign in</Link>
            <Link to="/book">Book a bay</Link>
            <Link to="/">Home</Link>
          </div>
        </nav>
      </div>

      <div className="footer__bottom">
        <div className="container footer__bottom-inner">
          <span className="footer__small">© {new Date().getFullYear()} PARQCO. All rights reserved.</span>
          <span className="footer__small">Smart parking management system</span>
        </div>
      </div>
    </footer>
  );
}
