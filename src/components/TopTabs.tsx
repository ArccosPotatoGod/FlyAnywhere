import { useNavigate, useLocation } from 'react-router-dom';

export default function TopTabs() {
  const navigate = useNavigate();
  const location = useLocation();
  const current = location.pathname === '/favorites' ? 'favorites' : 'home';

  return (
    <div className="top-tabs">
      <button className={`top-tab ${current === 'home' ? 'active' : ''}`} onClick={() => navigate('/')}>
        对话
      </button>
      <button className={`top-tab ${current === 'favorites' ? 'active' : ''}`} onClick={() => navigate('/favorites')}>
        收藏
      </button>
    </div>
  );
}
