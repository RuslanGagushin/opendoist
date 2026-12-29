import { useEffect, useState } from 'react';

/** Phone layout (under 768 px wide), following window resizes. */
export function usePhone() {
  const [phone, setPhone] = useState(() => window.innerWidth < 768);
  useEffect(() => {
    const h = () => setPhone(window.innerWidth < 768);
    window.addEventListener('resize', h);
    return () => window.removeEventListener('resize', h);
  }, []);
  return phone;
}
