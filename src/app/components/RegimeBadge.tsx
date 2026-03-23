import { Badge } from '@/app/components/ui/badge';
import { Activity } from 'lucide-react';

interface RegimeBadgeProps {
  regime: string;
}

export function RegimeBadge({ regime }: RegimeBadgeProps) {
  const normalized = regime.toLowerCase();
  const isNegative = normalized.includes('high') || normalized.includes('risk_off');
  const isPositive = !isNegative && (normalized.includes('low') || normalized.includes('risk_on'));
  
  return (
    <Badge 
      className={`gap-1.5 ${
        isPositive 
          ? 'bg-green-500/20 text-green-400 border-green-500/30' 
          : 'bg-orange-500/20 text-orange-400 border-orange-500/30'
      }`}
    >
      <Activity className="size-3" />
      {regime}
    </Badge>
  );
}
