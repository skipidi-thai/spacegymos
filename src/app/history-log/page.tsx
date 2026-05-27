'use client';

import React, { useState, useEffect } from 'react';
import { useFirestore, useUser, useCollection } from '@/firebase';
import { collection, query, orderBy, limit, startAfter, getDocs, where, Timestamp } from 'firebase/firestore';
import { format } from 'date-fns';
import { History, Search, Loader2, Filter, AlertCircle, ChevronLeft, ChevronRight, User as UserIcon } from 'lucide-react';
import { 
  Table, 
  TableBody, 
  TableCell, 
  TableHead, 
  TableHeader, 
  TableRow 
} from '@/components/ui/table';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CustomDateRangePicker } from '@/components/ui/custom-date-range-picker';
import type { DateRange } from "react-day-picker";

interface AuditLog {
  id: string;
  userId: string;
  userEmail: string;
  userName?: string;
  action: string;
  entityType: string;
  entityId?: string;
  details?: any;
  timestamp: any;
  ipAddress?: string;
  userAgent?: string;
  branchId?: string;
}

const PAGE_SIZE = 20;

export default function HistoryLogPage() {
  const { user, isUserLoading } = useUser();
  const firestore = useFirestore();

  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [dateRange, setDateRange] = useState<DateRange | undefined>();
  const [actionFilter, setActionFilter] = useState('all');
  
  // Pagination
  const [lastVisible, setLastVisible] = useState<any>(null);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(1);
  const [isPaginating, setIsPaginating] = useState(false);

  // Users lookup for filter
  const usersQuery = firestore ? collection(firestore, 'employees') : null;
  const { data: usersData } = useCollection(usersQuery);

  const fetchLogs = async (isLoadMore = false) => {
    if (!firestore || !user) return;
    
    if (isLoadMore) setIsPaginating(true);
    else setLoading(true);
    setError(null);

    try {
      let q = query(
        collection(firestore, 'audit_logs'),
        orderBy('timestamp', 'desc')
      );

      // Note: Complex filtering with inequalities (date) and other fields 
      // requires compound indexes in Firestore. For robust search, 
      // it's often better to do basic query + client-side filtering if volume allows,
      // or set up proper Firestore indexes.
      
      // If we have a specific start date filter, we can apply it
      if (dateRange?.from && !searchTerm && actionFilter === 'all') {
         q = query(
             collection(firestore, 'audit_logs'),
             where('timestamp', '>=', Timestamp.fromDate(dateRange.from)),
             orderBy('timestamp', 'desc')
         );
      }

      if (isLoadMore && lastVisible) {
        q = query(q, startAfter(lastVisible), limit(PAGE_SIZE));
      } else {
        q = query(q, limit(PAGE_SIZE));
      }

      const querySnapshot = await getDocs(q);
      const newLogs = querySnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as AuditLog[];

      setLogs(prev => isLoadMore ? [...prev, ...newLogs] : newLogs);
      
      const lastDoc = querySnapshot.docs[querySnapshot.docs.length - 1];
      setLastVisible(lastDoc);
      setHasMore(querySnapshot.docs.length === PAGE_SIZE);
      
    } catch (err: any) {
      console.error("Error fetching audit logs:", err);
      setError("ไม่สามารถโหลดข้อมูลประวัติการทำงานได้ กรุณาตรวจสอบสิทธิ์การเข้าถึง");
    } finally {
      setLoading(false);
      setIsPaginating(false);
    }
  };

  useEffect(() => {
    if (!isUserLoading && user) {
      fetchLogs();
    }
  }, [user, isUserLoading]);

  // Client-side filtering for complex search conditions
  const filteredLogs = logs.filter(log => {
      // 1. Action Filter
      if (actionFilter !== 'all' && log.action !== actionFilter) return false;
      
      // 2. Date Range Filter (Client-side fallback if not handled by query)
      if (dateRange?.from) {
          const logDate = log.timestamp?.toDate ? log.timestamp.toDate() : new Date(log.timestamp);
          if (logDate < dateRange.from) return false;
          if (dateRange.to) {
              const toDate = new Date(dateRange.to);
              toDate.setHours(23, 59, 59, 999);
              if (logDate > toDate) return false;
          }
      }

      // 3. Search Term (Email, Name, Action, Entity)
      if (searchTerm) {
          const search = searchTerm.toLowerCase();
          const matchesEmail = log.userEmail?.toLowerCase().includes(search);
          const matchesName = log.userName?.toLowerCase().includes(search);
          const matchesAction = log.action?.toLowerCase().includes(search);
          const matchesEntity = log.entityType?.toLowerCase().includes(search);
          const matchesId = log.entityId?.toLowerCase().includes(search);
          
          if (!matchesEmail && !matchesName && !matchesAction && !matchesEntity && !matchesId) {
              return false;
          }
      }

      return true;
  });

  const getActionColor = (action: string) => {
      const a = action.toLowerCase();
      if (a.includes('create') || a.includes('add') || a.includes('login')) return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      if (a.includes('delete') || a.includes('remove') || a.includes('logout')) return 'bg-rose-100 text-rose-800 border-rose-200';
      if (a.includes('update') || a.includes('edit')) return 'bg-amber-100 text-amber-800 border-amber-200';
      return 'bg-blue-100 text-blue-800 border-blue-200';
  };

  const formatTimestamp = (ts: any) => {
      if (!ts) return '-';
      try {
          const date = ts.toDate ? ts.toDate() : new Date(ts);
          return format(date, 'dd/MM/yyyy HH:mm:ss');
      } catch {
          return '-';
      }
  };

  const formatDetails = (details: any) => {
      if (!details) return '-';
      if (typeof details === 'string') return details;
      try {
          return JSON.stringify(details, null, 2);
      } catch {
          return 'Complex data';
      }
  };

  if (isUserLoading) {
      return <div className="flex h-[50vh] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  }

  if (!user || (user.email !== 'admin@skipidi.com' && !user.email?.includes('admin'))) {
      return (
          <div className="flex flex-col h-[50vh] items-center justify-center text-center px-4">
              <AlertCircle className="h-12 w-12 text-rose-500 mb-4" />
              <h2 className="text-2xl font-bold text-slate-800 mb-2">Access Denied</h2>
              <p className="text-slate-500">คุณไม่มีสิทธิ์เข้าถึงหน้านี้ (สำหรับ Superadmin เท่านั้น)</p>
          </div>
      );
  }

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-black text-slate-900 flex items-center gap-3">
            <History className="h-8 w-8 text-primary" />
            System History Log
          </h1>
          <p className="text-slate-500 mt-1">ตรวจสอบประวัติการใช้งานและการเปลี่ยนแปลงข้อมูลในระบบ</p>
        </div>
        <Button onClick={() => fetchLogs()} variant="outline" className="gap-2">
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} /> Refresh
        </Button>
      </div>

      <Card className="border-none shadow-sm bg-white">
        <CardHeader className="bg-slate-50/50 border-b pb-4">
          <div className="flex flex-col lg:flex-row gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input 
                placeholder="ค้นหาผู้ใช้, การกระทำ, หรือข้อมูล..." 
                className="pl-10"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap sm:flex-nowrap gap-4">
                <CustomDateRangePicker 
                    date={dateRange} 
                    onDateChange={setDateRange} 
                />
                <Select value={actionFilter} onValueChange={setActionFilter}>
                    <SelectTrigger className="w-[180px]">
                        <Filter className="w-4 h-4 mr-2 text-slate-500" />
                        <SelectValue placeholder="ทุกการกระทำ" />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">ทุกการกระทำ (All)</SelectItem>
                        <SelectItem value="login">เข้าสู่ระบบ (Login)</SelectItem>
                        <SelectItem value="logout">ออกจากระบบ (Logout)</SelectItem>
                        <SelectItem value="create">สร้างข้อมูล (Create)</SelectItem>
                        <SelectItem value="update">แก้ไขข้อมูล (Update)</SelectItem>
                        <SelectItem value="delete">ลบข้อมูล (Delete)</SelectItem>
                        <SelectItem value="export">ส่งออกข้อมูล (Export)</SelectItem>
                    </SelectContent>
                </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50 hover:bg-slate-50">
                  <TableHead className="w-[180px] font-bold">วัน/เวลา</TableHead>
                  <TableHead className="font-bold">ผู้ใช้งาน</TableHead>
                  <TableHead className="font-bold">การกระทำ</TableHead>
                  <TableHead className="font-bold">เป้าหมาย (Entity)</TableHead>
                  <TableHead className="hidden md:table-cell font-bold">รายละเอียด</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading && logs.length === 0 ? (
                    <TableRow>
                        <TableCell colSpan={5} className="h-32 text-center">
                            <div className="flex flex-col items-center justify-center text-slate-500 gap-2">
                                <Loader2 className="h-6 w-6 animate-spin text-primary" />
                                <p>กำลังดึงข้อมูลประวัติ...</p>
                            </div>
                        </TableCell>
                    </TableRow>
                ) : filteredLogs.length === 0 ? (
                    <TableRow>
                        <TableCell colSpan={5} className="h-32 text-center text-slate-500">
                            ไม่พบข้อมูลประวัติที่ตรงกับเงื่อนไข
                        </TableCell>
                    </TableRow>
                ) : (
                    filteredLogs.map((log) => (
                        <TableRow key={log.id} className="hover:bg-slate-50/50">
                            <TableCell className="text-sm font-medium text-slate-600 whitespace-nowrap">
                                {formatTimestamp(log.timestamp)}
                            </TableCell>
                            <TableCell>
                                <div className="flex items-center gap-2">
                                    <div className="h-8 w-8 rounded-full bg-slate-100 flex items-center justify-center shrink-0">
                                        <UserIcon className="h-4 w-4 text-slate-500" />
                                    </div>
                                    <div className="flex flex-col">
                                        <span className="text-sm font-bold text-slate-900">{log.userName || log.userEmail.split('@')[0]}</span>
                                        <span className="text-xs text-slate-500">{log.userEmail}</span>
                                    </div>
                                </div>
                            </TableCell>
                            <TableCell>
                                <Badge variant="outline" className={cn("uppercase text-[10px] font-black tracking-widest", getActionColor(log.action))}>
                                    {log.action}
                                </Badge>
                            </TableCell>
                            <TableCell>
                                <div className="flex flex-col">
                                    <span className="text-sm font-semibold text-slate-800">{log.entityType}</span>
                                    {log.entityId && <span className="text-xs font-mono text-slate-400">ID: {log.entityId}</span>}
                                </div>
                            </TableCell>
                            <TableCell className="hidden md:table-cell max-w-xs">
                                <div className="text-xs text-slate-600 truncate bg-slate-50 p-2 rounded border" title={formatDetails(log.details)}>
                                    {formatDetails(log.details)}
                                </div>
                            </TableCell>
                        </TableRow>
                    ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {hasMore && !searchTerm && !dateRange?.from && (
          <div className="flex justify-center mt-6">
              <Button 
                variant="outline" 
                onClick={() => fetchLogs(true)} 
                disabled={isPaginating}
                className="bg-white"
              >
                  {isPaginating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ChevronDown className="mr-2 h-4 w-4" />}
                  โหลดข้อมูลเพิ่มเติม
              </Button>
          </div>
      )}
    </div>
  );
}
