import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';

const leads = [
  { name: 'Olivia Martin', email: 'olivia.martin@email.com', status: 'New', avatar: 'https://picsum.photos/seed/1/40/40', dataAiHint: 'woman portrait' },
  { name: 'Jackson Lee', email: 'jackson.lee@email.com', status: 'Contacted', avatar: 'https://picsum.photos/seed/2/40/40', dataAiHint: 'man portrait' },
  { name: 'Isabella Nguyen', email: 'isabella.nguyen@email.com', status: 'Booked', avatar: 'https://picsum.photos/seed/3/40/40', dataAiHint: 'woman face' },
  { name: 'William Kim', email: 'will@email.com', status: 'No-Show', avatar: 'https://picsum.photos/seed/4/40/40', dataAiHint: 'man face' },
  { name: 'Sofia Davis', email: 'sofia.davis@email.com', status: 'New', avatar: 'https://picsum.photos/seed/5/40/40', dataAiHint: 'woman person' },
]

export function RecentLeads() {
  const getBadgeVariant = (status: string) => {
    switch (status) {
      case 'New':
        return 'default';
      case 'Booked':
        return 'secondary';
      case 'No-Show':
        return 'destructive';
      default:
        return 'outline';
    }
  };
  return (
    <div className="space-y-8">
      {leads.map((lead, index) => (
        <div key={index} className="flex items-center">
          <Avatar className="h-9 w-9">
            <AvatarImage src={lead.avatar} alt="Avatar" data-ai-hint={lead.dataAiHint} />
            <AvatarFallback>{lead.name.charAt(0)}</AvatarFallback>
          </Avatar>
          <div className="ml-4 space-y-1">
            <p className="text-sm font-medium leading-none">{lead.name}</p>
            <p className="text-sm text-muted-foreground">{lead.email}</p>
          </div>
          <div className="ml-auto font-medium">
             <Badge variant={getBadgeVariant(lead.status)}>{lead.status}</Badge>
          </div>
        </div>
      ))}
    </div>
  );
}
