'use client';

import * as React from 'react';
import type { Lead, LeadStatus } from '@/lib/types';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { MoreHorizontal } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '../ui/avatar';
import { SmartNotesDialog } from './smart-notes-dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';

const initialLeads: Lead[] = [
  { id: 'LD001', name: 'John Doe', contact: 'john.d@example.com', branch: 'Downtown', status: 'New', lastContact: '2023-10-26', campaignId: 'FB_Fall23', avatar: 'https://picsum.photos/seed/10/40/40' },
  { id: 'LD002', name: 'Jane Smith', contact: 'jane.s@example.com', branch: 'Uptown', status: 'Contacted', lastContact: '2023-10-25', campaignId: 'IG_Winter23', avatar: 'https://picsum.photos/seed/11/40/40' },
  { id: 'LD003', name: 'Mike Johnson', contact: 'mike.j@example.com', branch: 'Downtown', status: 'Booked', lastContact: '2023-10-24', campaignId: 'FB_Fall23', avatar: 'https://picsum.photos/seed/12/40/40' },
  { id: 'LD004', name: 'Emily Brown', contact: 'emily.b@example.com', branch: 'Eastside', status: 'No-Show', lastContact: '2023-10-22', campaignId: 'Web_Organic', avatar: 'https://picsum.photos/seed/13/40/40' },
  { id: 'LD005', name: 'Chris Wilson', contact: 'chris.w@example.com', branch: 'Uptown', status: 'Callback', lastContact: '2023-10-26', campaignId: 'IG_Winter23', avatar: 'https://picsum.photos/seed/14/40/40' },
];

const leadStatuses: LeadStatus[] = ['New', 'Contacted', 'Booked', 'No-Show', 'Callback'];

export function LeadsTable() {
  const [leads, setLeads] = React.useState<Lead[]>(initialLeads);
  const [selectedLead, setSelectedLead] = React.useState<Lead | null>(null);
  const [isNotesOpen, setIsNotesOpen] = React.useState(false);

  const handleStatusChange = (leadId: string, newStatus: LeadStatus) => {
    setLeads(leads.map(lead => lead.id === leadId ? { ...lead, status: newStatus } : lead));
  };
  
  const handleOpenNotes = (lead: Lead) => {
    setSelectedLead(lead);
    setIsNotesOpen(true);
  };

  const getBadgeVariant = (status: string) => {
    switch (status) {
      case 'New': return 'default';
      case 'Booked': return 'secondary';
      case 'No-Show': return 'destructive';
      case 'Contacted': return 'outline';
      case 'Callback': return 'outline';
      default: return 'outline';
    }
  };


  return (
    <>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Customer</TableHead>
              <TableHead>Branch</TableHead>
              <TableHead>Last Contact</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {leads.map((lead) => (
              <TableRow key={lead.id}>
                <TableCell className="font-medium">
                  <div className="flex items-center gap-3">
                    <Avatar className="h-9 w-9">
                      <AvatarImage src={lead.avatar} alt={lead.name} data-ai-hint="person portrait" />
                      <AvatarFallback>{lead.name.charAt(0)}</AvatarFallback>
                    </Avatar>
                    <div className="grid">
                      <span>{lead.name}</span>
                      <span className="text-xs text-muted-foreground">{lead.contact}</span>
                    </div>
                  </div>
                </TableCell>
                <TableCell>{lead.branch}</TableCell>
                <TableCell>{lead.lastContact}</TableCell>
                <TableCell>
                   <Select value={lead.status} onValueChange={(value: LeadStatus) => handleStatusChange(lead.id, value)}>
                    <SelectTrigger className="w-[120px] text-xs h-8">
                      <SelectValue placeholder="Status" />
                    </SelectTrigger>
                    <SelectContent>
                      {leadStatuses.map(status => (
                        <SelectItem key={status} value={status}>
                          <Badge variant={getBadgeVariant(status)} className="w-full text-center justify-center">{status}</Badge>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </TableCell>
                <TableCell>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button aria-haspopup="true" size="icon" variant="ghost">
                        <MoreHorizontal className="h-4 w-4" />
                        <span className="sr-only">Toggle menu</span>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => handleOpenNotes(lead)}>View/Edit Notes</DropdownMenuItem>
                      <DropdownMenuItem>View Details</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <SmartNotesDialog
        lead={selectedLead}
        isOpen={isNotesOpen}
        onOpenChange={(open) => {
          setIsNotesOpen(open);
          if (!open) {
            setSelectedLead(null);
          }
        }}
      />
    </>
  );
}
