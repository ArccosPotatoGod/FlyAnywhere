import { useNavigate, useLocation } from 'react-router-dom';

export default function BottomNav() {
  const navigate = useNavigate();
  const location = useLocation();
  const current = location.pathname === '/favorites' ? 'favorites' : 'home';

  return (
    <nav className="bottom-nav">
      <button className={`bottom-nav-btn ${current === 'home' ? 'active' : ''}`} onClick={() => navigate('/')}>
        对话
      </button>
      <button className={`bottom-nav-btn ${current === 'favorites' ? 'active' : ''}`} onClick={() => navigate('/favorites')}>
        收藏
      </button>
      <div className={`bottom-nav-indicator ${current === 'favorites' ? 'right' : 'left'}`} />
    </nav>
  );
}
