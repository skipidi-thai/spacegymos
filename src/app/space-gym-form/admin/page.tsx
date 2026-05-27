'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useFirestore, useCollection, useUser, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy, deleteDoc, doc } from 'firebase/firestore';
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Loader2, User, FileText, Calendar, Eye, Trash2, Search, X, Filter, ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { AdminGate } from '@/components/space-gym-form/admin-gate';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from '@/hooks/use-toast';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const ITEMS_PER_PAGE = 9;

export default function AdminDashboardPage() {
  const db = useFirestore();
  const { toast } = useToast();
  const [isDeleting, setIsDeleting] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [programFilter, setProgramFilter] = useState("all");
  const [contractsPage, setContractsPage] = useState(1);
  const [infoPage, setInfoPage] = useState(1);

  const contractsQuery = useMemoFirebase(() => {
    if (!db) return null;
    return query(collection(db, 'membership_agreements'), orderBy('createdAt', 'desc'));
  }, [db]);

  const infoQuery = useMemoFirebase(() => {
    if (!db) return null;
    return query(collection(db, 'member_health_info'), orderBy('createdAt', 'desc'));
  }, [db]);

  const { data: contracts, isLoading: contractsLoading } = useCollection(contractsQuery);
  const { data: infoForms, isLoading: infoLoading } = useCollection(infoQuery);

  const filteredContracts = useMemo(() => {
    if (!contracts) return [];
    let results = contracts as any[];

    const queryTerm = searchQuery.toLowerCase().trim();
    if (queryTerm) {
      results = results.filter((c: any) => 
        c.memberName?.toLowerCase().includes(queryTerm) || 
        c.phone?.includes(queryTerm)
      );
    }

    if (programFilter !== "all") {
      results = results.filter((c: any) => c.programId === programFilter);
    }

    return results;
  }, [contracts, searchQuery, programFilter]);

  const filteredInfoForms = useMemo(() => {
    if (!infoForms) return [];
    const queryTerm = searchQuery.toLowerCase().trim();
    if (!queryTerm) return infoForms;
    return infoForms.filter((f: any) => 
      f.fullName?.toLowerCase().includes(queryTerm) || 
      f.phone?.includes(queryTerm)
    );
  }, [infoForms, searchQuery]);

  useEffect(() => {
    setContractsPage(1);
    setInfoPage(1);
  }, [searchQuery, programFilter]);

  const handleDelete = async (id: string, collectionName: string, name: string) => {
    if (!db) return;
    setIsDeleting(id);
    try {
      await deleteDoc(doc(db, collectionName, id));
      toast({
        title: "ลบข้อมูลสำเร็จ",
        description: `ลบข้อมูล ${name} เรียบร้อยแล้ว`,
      });
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "เกิดข้อผิดพลาด",
        description: "ไม่สามารถลบข้อมูลได้: " + error.message,
      });
    } finally {
      setIsDeleting(null);
    }
  };

  const DeleteDialog = ({ id, collectionName, name }: { id: string, collectionName: string, name: string }) => (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <button className="text-slate-400 hover:text-destructive transition-colors p-2 rounded-full hover:bg-destructive/10">
          <Trash2 className="w-4 h-4" />
        </button>
      </AlertDialogTrigger>
      <AlertDialogContent className="rounded-2xl">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-xl font-bold font-headline">ยืนยันการลบข้อมูล?</AlertDialogTitle>
          <AlertDialogDescription className="text-muted-foreground">
            คุณแน่ใจหรือไม่ว่าต้องการลบข้อมูล <span className="font-bold text-foreground">{name}</span>? 
            การกระทำนี้ไม่สามารถย้อนกลับได้
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="rounded-full">ยกเลิก</AlertDialogCancel>
          <AlertDialogAction 
            onClick={() => handleDelete(id, collectionName, name)}
            className="bg-destructive hover:bg-destructive/90 text-destructive-foreground rounded-full"
            disabled={isDeleting === id}
          >
            {isDeleting === id ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
            ยืนยันการลบ
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  const totalContracts = filteredContracts.length;
  const totalContractsPages = Math.ceil(totalContracts / ITEMS_PER_PAGE);
  const paginatedContracts = filteredContracts.slice((contractsPage - 1) * ITEMS_PER_PAGE, contractsPage * ITEMS_PER_PAGE);

  const totalInfo = filteredInfoForms.length;
  const totalInfoPages = Math.ceil(totalInfo / ITEMS_PER_PAGE);
  const paginatedInfo = filteredInfoForms.slice((infoPage - 1) * ITEMS_PER_PAGE, infoPage * ITEMS_PER_PAGE);

  const PaginationControls = ({ currentPage, totalPages, setPage }: { currentPage: number, totalPages: number, setPage: (p: number) => void }) => {
    if (totalPages <= 1) return null;
    return (
      <div className="col-span-full flex items-center justify-center gap-4 mt-8 pb-12">
        <Button 
          variant="outline" 
          size="icon" 
          className="rounded-full" 
          disabled={currentPage === 1}
          onClick={() => setPage(currentPage - 1)}
        >
          <ChevronLeft className="w-4 h-4" />
        </Button>
        <span className="text-sm font-bold text-slate-600">
          หน้า {currentPage} จาก {totalPages}
        </span>
        <Button 
          variant="outline" 
          size="icon" 
          className="rounded-full" 
          disabled={currentPage === totalPages}
          onClick={() => setPage(currentPage + 1)}
        >
          <ChevronRight className="w-4 h-4" />
        </Button>
      </div>
    );
  };
  
  return (
    <AdminGate>
      <div className="min-h-screen bg-background p-6 md:p-12">
        <div className="max-w-6xl mx-auto space-y-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h1 className="text-4xl font-black text-[#592B81] font-headline uppercase tracking-tight">Contract Admin</h1>
              <p className="text-muted-foreground font-medium">จัดการใบสัญญาสมาชิกและใบข้อมูลลูกค้า Space Gym ทั้งหมด</p>
            </div>
            <Link href="/space-gym-form">
              <Button variant="outline" className="rounded-full">กลับไปยังหน้าฟอร์ม</Button>
            </Link>
          </div>

          <div className="relative max-w-md">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input 
              placeholder="ค้นหาชื่อ หรือ เบอร์โทรศัพท์..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10 pr-10 h-12 rounded-full border-border bg-card shadow-sm focus:ring-[#592B81]"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery("")}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <Tabs defaultValue="contracts" className="w-full">
            <TabsList className="grid w-full grid-cols-2 max-w-sm mb-8 p-1 bg-muted rounded-full h-12">
              <TabsTrigger value="contracts" className="rounded-full data-[state=active]:bg-[#592B81] data-[state=active]:text-white transition-all font-bold text-xs">
                ใบสัญญา ({filteredContracts.length})
              </TabsTrigger>
              <TabsTrigger value="info" className="rounded-full data-[state=active]:bg-[#592B81] data-[state=active]:text-white transition-all font-bold text-xs">
                ใบ Info ({filteredInfoForms.length})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="contracts" className="animate-in fade-in-50 duration-300">
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-2">
                  <Filter className="w-4 h-4 text-muted-foreground" />
                  <span className="text-xs font-bold text-muted-foreground uppercase tracking-widest">Filter:</span>
                  <Select value={programFilter} onValueChange={setProgramFilter}>
                    <SelectTrigger className="w-[180px] h-9 rounded-full border-border bg-card shadow-sm font-bold text-xs">
                      <SelectValue placeholder="เลือกโปรแกรม" />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl">
                      <SelectItem value="all">ทั้งหมด (All Programs)</SelectItem>
                      <SelectItem value="flexi">Flexi</SelectItem>
                      <SelectItem value="silver">Silver</SelectItem>
                      <SelectItem value="gold">Gold</SelectItem>
                      <SelectItem value="platinum">Platinum</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {contractsLoading ? (
                <div className="py-20 flex flex-col items-center justify-center space-y-4">
                  <Loader2 className="w-10 h-10 animate-spin text-[#592B81]" />
                  <p className="text-muted-foreground font-medium">กำลังโหลดข้อมูลสัญญา...</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {paginatedContracts.map((contract: any) => (
                    <Card key={contract.id} className="rounded-xl shadow-lg border border-transparent hover:border-[#592B81] transition-all group">
                      <CardHeader>
                        <div className="flex justify-between items-start">
                          <CardTitle className="group-hover:text-[#592B81] transition-colors">{contract.memberName}</CardTitle>
                          <Badge variant="outline" className="font-mono text-xs">{contract.programId}</Badge>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-2 text-sm text-muted-foreground">
                        <div className="flex items-center gap-2">
                          <FileText className="w-4 h-4" />
                          <span>โทร: {contract.phone}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Calendar className="w-4 h-4" />
                          <span>วันที่บันทึก: {new Date(contract.createdAt.seconds * 1000).toLocaleDateString('th-TH')}</span>
                        </div>
                      </CardContent>
                      <CardFooter>
                        <div className="flex w-full justify-between items-center">
                          <DeleteDialog id={contract.id} collectionName="membership_agreements" name={contract.memberName} />
                          <Link href={`/space-gym-form/admin/${contract.id}`}>
                            <Button variant="ghost" className="text-[#592B81] hover:text-[#592B81] rounded-lg hover:bg-[#592B81]/10">
                              ดูรายละเอียด <Eye className="w-4 h-4 ml-2" />
                            </Button>
                          </Link>
                        </div>
                      </CardFooter>
                    </Card>
                  ))}
                  {filteredContracts.length === 0 && (
                    <div className="col-span-full py-20 text-center space-y-4 rounded-xl border border-dashed">
                      <FileText className="w-12 h-12 text-slate-200 mx-auto" />
                      <p className="text-muted-foreground font-medium">ไม่พบข้อมูลใบสัญญาสมาชิกที่ค้นหา</p>
                    </div>
                  )}
                  <PaginationControls currentPage={contractsPage} totalPages={totalContractsPages} setPage={setContractsPage} />
                </div>
              )}
            </TabsContent>

            <TabsContent value="info" className="animate-in fade-in-50 duration-300">
              {infoLoading ? (
                <div className="py-20 flex flex-col items-center justify-center space-y-4">
                  <Loader2 className="w-10 h-10 animate-spin text-[#592B81]" />
                  <p className="text-muted-foreground font-medium">กำลังโหลดข้อมูลใบ Info...</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {paginatedInfo.map((info: any) => (
                    <Card key={info.id} className="rounded-xl shadow-lg border border-transparent hover:border-[#592B81] transition-all group">
                      <CardHeader>
                          <CardTitle className="group-hover:text-[#592B81] transition-colors">{info.fullName}</CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-2 text-sm text-muted-foreground">
                          <div className="flex items-center gap-2">
                          <FileText className="w-4 h-4" />
                          <span>โทร: {info.phone}</span>
                          </div>
                          <div className="flex items-center gap-2">
                          <Calendar className="w-4 h-4" />
                          <span>วันที่บันทึก: {new Date(info.createdAt.seconds * 1000).toLocaleDateString('th-TH')}</span>
                          </div>
                      </CardContent>
                      <CardFooter>
                        <div className="flex w-full justify-between items-center">
                          <DeleteDialog id={info.id} collectionName="member_health_info" name={info.fullName} />
                          <Link href={`/space-gym-form/admin/info/${info.id}`}>
                            <Button variant="ghost" className="text-[#592B81] hover:text-[#592B81] rounded-lg hover:bg-[#592B81]/10">
                                ดูรายละเอียด <Eye className="w-4 h-4 ml-2" />
                            </Button>
                          </Link>
                        </div>
                      </CardFooter>
                    </Card>
                  ))}
                  {filteredInfoForms.length === 0 && (
                    <div className="col-span-full py-20 text-center space-y-4 rounded-xl border border-dashed">
                      <FileText className="w-12 h-12 text-slate-200 mx-auto" />
                      <p className="text-muted-foreground font-medium">ไม่พบข้อมูลใบ Info ที่ค้นหา</p>
                    </div>
                  )}
                  <PaginationControls currentPage={infoPage} totalPages={totalInfoPages} setPage={setInfoPage} />
                </div>
              )}
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </AdminGate>
  );
}