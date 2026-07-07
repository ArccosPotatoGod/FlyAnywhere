// (no React import needed)
import { useNavigate, useLocation } from 'react-router-dom';
import { Home, Star } from 'lucide-react';

export default function BottomNav() {
  const navigate = useNavigate();
  const location = useLocation();
  const current = location.pathname === '/favorites' ? 'favorites' : 'home';

  return (
    <nav className="bottom-nav">
      <button className={`bottom-nav-btn ${current === 'home' ? 'active' : ''}`} onClick={() => navigate('/')}>
        <Home size={22} />
      </button>
      <button className={`bottom-nav-btn ${current === 'favorites' ? 'active' : ''}`} onClick={() => navigate('/favorites')}>
        <Star size={22} />
      </button>
    </nav>
  );
}
