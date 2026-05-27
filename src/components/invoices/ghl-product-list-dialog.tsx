'use client';

import React, { useState, useMemo } from 'react';
import { 
    X, 
    Loader2, 
    Package,
    Search,
    RefreshCw,
    FileJson,
    Plus,
    Edit3,
    Trash2,
    Save,
    Sparkles,
    Building,
    Database,
    Info
} from 'lucide-react';
import { 
    Dialog, 
    DialogContent, 
    DialogHeader, 
    DialogTitle, 
    DialogDescription,
    DialogFooter
} from '@/components/ui/dialog';
import { 
    Table, 
    TableBody, 
    TableCell, 
    TableHead, 
    TableHeader, 
    TableRow 
} from "@/components/ui/table";
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, doc, setDoc, query, orderBy, getDocs, writeBatch, deleteDoc, where } from 'firebase/firestore';

interface GHLProductListDialogProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    branchName: string;
    apiKey: string;
    locationId: string;
    branchId?: string | null;
}

export function GHLProductListDialog({
    isOpen,
    onOpenChange,
    branchName,
    apiKey,
    locationId,
    branchId
}: GHLProductListDialogProps) {
    const { toast } = useToast();
    const firestore = useFirestore();
    
    // UI State
    const [syncing, setSyncing] = useState(false);
    const [smartSyncing, setSmartSyncing] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedProduct, setSelectedProduct] = useState<any | null>(null);

    // Local Products Collection
    const productsQuery = useMemoFirebase(() => {
        if (!firestore || !branchId) return null;
        return query(collection(firestore, 'branches', branchId, 'ghl_products'), orderBy('name', 'asc'));
    }, [firestore, branchId]);
    const { data: localProducts, isLoading: isLocalLoading } = useCollection(productsQuery);

    // JSON Viewer State
    const [selectedProductForJson, setSelectedProductForJson] = useState<any | null>(null);
    const [isJsonOpen, setIsJsonOpen] = useState(false);

    // Product Form State
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [editingProduct, setEditingProduct] = useState<any | null>(null);
    const [isSaving, setIsSaving] = useState(false);
    const [formName, setFormName] = useState('');
    const [formDescription, setFormDescription] = useState('');
    const [formPrice, setFormPrice] = useState('0');

    const handleSyncFromGhl = async () => {
        if (!apiKey || !locationId || !branchId || !firestore) return;
        setSyncing(true);
        try {
            const res = await fetch(`/api/ghl/products?locationId=${locationId}`, {
                headers: {
                    'x-ghl-api-key': apiKey,
                    'x-ghl-location-id': locationId
                }
            });
            const data = await res.json();
            if (res.ok) {
                const batch = writeBatch(firestore);
                const productsCollectionRef = collection(firestore, 'branches', branchId, 'ghl_products');
                
                (data.products || []).forEach((p: any) => {
                    let price = p.price;
                    let priceId = null;
                    if (p.variations && p.variations.length > 0) {
                        const variation = p.variations[0];
                        priceId = variation.price?.id || variation.id || null;
                        price = variation.price?.amount || variation.price || price;
                    }

                    const docId = p._id || p.id;
                    if (!docId) return;

                    const docRef = doc(productsCollectionRef, docId);
                    batch.set(docRef, {
                        ...p,
                        id: docId,
                        _id: docId,
                        extractedPrice: Number(price) || 0,
                        priceId: priceId,
                        updatedAt: new Date().toISOString()
                    }, { merge: true });
                });

                await batch.commit();
                toast({ title: "Sync Successful", description: `Updated ${data.products?.length || 0} products from GHL.` });
            }
        } catch (e: any) {
            toast({ variant: 'destructive', title: "Sync Failed", description: e.message });
        } finally {
            setSyncing(false);
        }
    };

    const handleSmartProductSync = async () => {
        if (!firestore || !branchId) return;
        setSmartSyncing(true);
        toast({ title: "Smart Product Sync Started", description: "Scanning invoices for product data..." });

        try {
            const invoicesRef = collection(firestore, 'branches', branchId, 'ghl_invoices');
            const invoicesSnap = await getDocs(invoicesRef);
            
            const productMap = new Map<string, any>();

            // Only capture real IDs (24 hex characters), skip manual entries
            const isGhlId = (id: any) => typeof id === 'string' && /^[0-9a-fA-F]{24}$/.test(id);

            invoicesSnap.docs.forEach(docSnap => {
                const invoice = docSnap.data();
                if (invoice.invoiceItems && Array.isArray(invoice.invoiceItems)) {
                    invoice.invoiceItems.forEach((item: any) => {
                        const pid = item.productId;
                        
                        if (!isGhlId(pid)) return;

                        if (!productMap.has(pid)) {
                            productMap.set(pid, {
                                id: pid,
                                _id: pid,
                                name: item.name,
                                description: item.description || '',
                                extractedPrice: item.amount || 0,
                                priceId: item.priceId || null,
                                source: 'invoice_extraction'
                            });
                        }
                    });
                }
            });

            if (productMap.size === 0) {
                toast({ title: "No Data Found", description: "No valid GHL products could be extracted from existing invoices." });
                setSmartSyncing(false);
                return;
            }

            const batch = writeBatch(firestore);
            const productsCollectionRef = collection(firestore, 'branches', branchId, 'ghl_products');
            
            productMap.forEach((product, pid) => {
                const docRef = doc(productsCollectionRef, pid);
                batch.set(docRef, {
                    ...product,
                    updatedAt: new Date().toISOString()
                }, { merge: true });
            });

            await batch.commit();
            toast({ title: "Smart Sync Complete", description: `Extracted and mapped ${productMap.size} unique GHL products.` });

        } catch (e: any) {
            toast({ variant: 'destructive', title: "Smart Sync Failed", description: e.message });
        } finally {
            setSmartSyncing(false);
        }
    };

    const handleOpenForm = (product: any = null) => {
        setEditingProduct(product);
        setFormName(product ? product.name : '');
        setFormDescription(product ? (product.description || '') : '');
        setFormPrice(product ? String(product.extractedPrice || 0) : '0');
        setIsFormOpen(true);
    };

    const handleSaveProduct = async () => {
        if (!formName.trim() || !branchId || !firestore) {
            toast({ variant: 'destructive', title: 'Validation Error', description: 'Product name is required.' });
            return;
        }

        setIsSaving(true);
        try {
            // Save ONLY to local Firestore to avoid GHL API errors
            const finalId = editingProduct?.id || `local_${Date.now()}`;
            const docRef = doc(firestore, 'branches', branchId, 'ghl_products', finalId);
            await setDoc(docRef, {
                id: finalId,
                _id: finalId,
                name: formName.trim(),
                description: formDescription.trim(),
                extractedPrice: Number(formPrice) || 0,
                updatedAt: new Date().toISOString()
            }, { merge: true });

            toast({ title: editingProduct ? 'Product Updated Locally' : 'Product Created Locally' });
            setIsFormOpen(false);
        } catch (e: any) {
            toast({ variant: 'destructive', title: 'Error', description: e.message });
        } finally {
            setIsSaving(false);
        }
    };

    const handleDeleteProduct = async (product: any) => {
        if (!product || !branchId || !firestore) return;
        try {
            // Delete immediately as requested
            await deleteDoc(doc(firestore, 'branches', branchId, 'ghl_products', product.id));
            toast({ title: 'Product Removed Locally' });
            if (selectedProduct?.id === product.id) setSelectedProduct(null);
        } catch (e: any) {
            toast({ variant: 'destructive', title: 'Delete Failed', description: e.message });
        }
    };

    const filteredProducts = (localProducts || []).filter(p => 
        (p.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (p.description || '').toLowerCase().includes(searchTerm.toLowerCase())
    );

    return (
        <React.Fragment>
            <Dialog open={isOpen} onOpenChange={onOpenChange}>
                <DialogContent className="max-w-[95vw] xl:max-w-7xl h-[90vh] flex flex-col p-0 rounded-[2.5rem] border-none shadow-2xl bg-white text-slate-900">
                    <DialogHeader className="p-10 pb-6 border-b bg-slate-50/50 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-6 text-left text-slate-900">
                        <div className="text-left text-slate-900">
                            <DialogTitle className="text-3xl font-black uppercase tracking-tight flex items-center gap-3 text-slate-900 text-left">
                                <Package className="text-primary h-8 w-8" strokeWidth={3} /> GHL PRODUCTS CATALOG
                            </DialogTitle>
                            <DialogDescription className="text-xs font-bold text-slate-400 uppercase tracking-widest text-left mt-1">
                                <Building className="inline-block h-3 w-3 mr-1" /> Branch: {branchName}
                            </DialogDescription>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-slate-900">
                            <div className="relative w-64 text-left text-slate-900">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                                <Input 
                                    placeholder="Search local catalog..." 
                                    className="pl-10 rounded-xl border-slate-200 h-11 shadow-sm bg-white text-slate-900"
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                />
                            </div>
                            <div className="flex gap-2 text-slate-900">
                                <Button 
                                    variant="outline" 
                                    size="sm" 
                                    onClick={handleSyncFromGhl} 
                                    disabled={syncing || isLocalLoading}
                                    className="h-11 rounded-xl border-slate-200 font-bold uppercase text-[10px] tracking-widest px-4 text-slate-900"
                                >
                                    <RefreshCw size={14} className={cn("mr-2", syncing && "animate-spin")} />
                                    Sync from GHL
                                </Button>
                                <Button 
                                    variant="outline" 
                                    size="sm" 
                                    onClick={handleSmartProductSync} 
                                    disabled={smartSyncing || isLocalLoading}
                                    className="h-11 rounded-xl border-emerald-100 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-bold uppercase text-[10px] tracking-widest px-4 text-slate-900"
                                >
                                    <Sparkles size={14} className={cn("mr-2", smartSyncing && "animate-spin")} />
                                    Smart Product
                                </Button>
                                <Button 
                                    onClick={() => handleOpenForm()}
                                    className="h-11 rounded-xl bg-primary hover:bg-primary/90 font-black uppercase text-[10px] tracking-widest px-6 border-none shadow-lg shadow-primary/20 text-white"
                                >
                                    <Plus className="mr-2 h-5 w-5" /> Add Product
                                </Button>
                            </div>
                        </div>
                    </DialogHeader>

                    <div className="flex-1 overflow-hidden flex flex-row bg-white text-slate-900">
                        {/* Main Product Table */}
                        <div className="flex-1 flex flex-col min-w-0 text-left text-slate-900">
                            {isLocalLoading ? (
                                <div className="flex-1 flex flex-col items-center justify-center gap-4 text-center">
                                    <Loader2 className="h-12 w-12 animate-spin text-primary" />
                                    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 text-center">Loading Catalog...</p>
                                </div>
                            ) : filteredProducts.length === 0 ? (
                                <div className="flex-1 flex flex-col items-center justify-center text-slate-300 gap-6 py-20 text-center text-slate-900">
                                    <div className="bg-slate-50 p-8 rounded-[2rem] text-slate-900">
                                        <Package size={80} className="opacity-10" />
                                    </div>
                                    <div className="space-y-2 text-center text-slate-900">
                                        <p className="font-black uppercase tracking-widest text-sm text-slate-400 text-center">No products found</p>
                                        <p className="text-xs font-medium text-slate-300 text-center">Sync with GHL or add a new product to start.</p>
                                    </div>
                                </div>
                            ) : (
                                <ScrollArea className="flex-1 text-slate-900">
                                    <div className="p-0 text-left text-slate-900">
                                        <Table className="text-left relative text-slate-900">
                                            <TableHeader className="bg-slate-50/50 sticky top-0 z-10 text-left border-b shadow-sm text-slate-900">
                                                <TableRow className="border-none text-[11px] font-black text-slate-400 uppercase tracking-widest text-left text-slate-900">
                                                    <TableHead className="py-6 text-left pl-10 text-slate-900">PRODUCT NAME</TableHead>
                                                    <TableHead className="py-6 text-center w-[200px] text-slate-900">ID (_ID)</TableHead>
                                                    <TableHead className="py-6 text-right w-[150px] text-slate-900">PRICE</TableHead>
                                                    <TableHead className="py-6 text-right pr-10 w-[150px] text-slate-900">ACTIONS</TableHead>
                                                </TableRow>
                                            </TableHeader>
                                            <TableBody className="text-left text-slate-900">
                                                {filteredProducts.map((p, idx) => (
                                                    <TableRow 
                                                        key={p.id ? `${p.id}-${idx}` : `p-${idx}`} 
                                                        className={cn(
                                                            "hover:bg-slate-50/50 transition-colors border-b border-slate-50 last:border-none text-left cursor-pointer group text-slate-900",
                                                            selectedProduct?.id === p.id && "bg-blue-50/50"
                                                        )}
                                                        onClick={() => setSelectedProduct(p)}
                                                    >
                                                        <TableCell className="py-6 pl-10 text-left text-slate-900">
                                                            <div className="flex flex-col text-left text-slate-900">
                                                                <span className="font-black text-slate-800 text-sm uppercase tracking-tight group-hover:text-primary transition-colors">{p.name}</span>
                                                                <div className="text-[10px] text-slate-400 mt-1 truncate max-w-[250px] font-medium" dangerouslySetInnerHTML={{ __html: (p.description || '-').replace(/<[^>]*>?/gm, '') }} />
                                                            </div>
                                                        </TableCell>
                                                        <TableCell className="py-6 text-center font-mono text-[10px] text-slate-400 text-slate-900">
                                                            {String(p._id || p.id || '').substring(0, 12)}...
                                                        </TableCell>
                                                        <TableCell className="py-6 text-right text-slate-900">
                                                            <span className="text-lg font-black text-slate-900 tracking-tighter">
                                                                ฿{(p.extractedPrice || 0).toLocaleString('en-US', { minimumFractionDigits: 0 })}
                                                            </span>
                                                        </TableCell>
                                                        <TableCell className="py-6 pr-10 text-right text-slate-900">
                                                            <div className="flex justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity text-slate-900">
                                                                <Button variant="ghost" size="icon" className="rounded-xl h-9 w-9 hover:bg-blue-50 text-blue-600" onClick={(e) => { e.stopPropagation(); handleOpenForm(p); }}><Edit3 size={18} /></Button>
                                                                <Button variant="ghost" size="icon" className="rounded-xl h-9 w-9 hover:bg-slate-100 text-slate-400" onClick={(e) => { e.stopPropagation(); setSelectedProductForJson(p); setIsJsonOpen(true); }}><FileJson size={18} /></Button>
                                                                <Button variant="ghost" size="icon" className="rounded-xl h-9 w-9 hover:bg-rose-50 text-rose-500" onClick={(e) => { e.stopPropagation(); handleDeleteProduct(p); }}><Trash2 size={18} /></Button>
                                                            </div>
                                                        </TableCell>
                                                    </TableRow>
                                                ))}
                                            </TableBody>
                                        </Table>
                                    </div>
                                </ScrollArea>
                            )}
                        </div>

                        {/* Product Detail Sidebar */}
                        <div className="w-[400px] border-l bg-slate-50/50 flex flex-col shrink-0 animate-in slide-in-from-right-4 duration-300 text-left text-slate-900">
                            {!selectedProduct ? (
                                <div className="flex-1 flex flex-col items-center justify-center p-10 text-center gap-4 text-slate-900">
                                    <div className="p-6 bg-white rounded-full shadow-sm border border-slate-100 text-slate-200 text-slate-900">
                                        <Info size={32} />
                                    </div>
                                    <p className="text-sm font-bold text-slate-400 uppercase tracking-widest text-center text-slate-900">Select a product to view detailed pricing</p>
                                </div>
                            ) : (
                                <ScrollArea className="flex-1 text-slate-900">
                                    <div className="p-8 space-y-10 text-left text-slate-900">
                                        <div className="space-y-4 text-left text-slate-900">
                                            <div className="text-[10px] font-black text-primary uppercase tracking-[0.2em] mb-4 text-left">Product Overview</div>
                                            <div className="space-y-1 text-left text-slate-900">
                                                <h3 className="text-2xl font-black text-slate-900 uppercase tracking-tight leading-none text-left">{selectedProduct.name}</h3>
                                                <p className="text-xs font-mono text-slate-400 break-all pt-2 text-left">_id: {selectedProduct._id || selectedProduct.id}</p>
                                            </div>
                                            <div className="p-5 bg-white rounded-2xl border border-slate-100 shadow-sm text-sm text-slate-600 leading-relaxed italic text-left text-slate-900" dangerouslySetInnerHTML={{ __html: selectedProduct.description || 'No description provided.' }} />
                                        </div>

                                        <div className="h-px bg-slate-200/50 w-full text-slate-900" />

                                        <div className="space-y-6 text-left text-slate-900">
                                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-4 text-left">Price Information (GHL)</div>
                                            
                                            {selectedProduct.variations && selectedProduct.variations.length > 0 ? (
                                                <div className="space-y-4 text-left text-slate-900">
                                                    {selectedProduct.variations.map((v: any, vIdx: number) => (
                                                        <div key={vIdx} className="p-5 bg-white rounded-2xl border-2 border-slate-100 shadow-sm space-y-4 text-left text-slate-900">
                                                            <div className="flex justify-between items-start text-left text-slate-900">
                                                                <div className="text-left text-slate-900">
                                                                    <Badge variant="secondary" className="bg-slate-100 text-slate-600 text-[9px] font-black mb-1 uppercase tracking-tight text-slate-900">Variation</Badge>
                                                                    <p className="font-black text-slate-800 text-base">{v.name || 'Standard'}</p>
                                                                </div>
                                                                <div className="text-right text-slate-900">
                                                                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest text-right">Amount</p>
                                                                    <p className="text-xl font-black text-emerald-600 text-right">฿{(v.price?.amount || v.price || 0).toLocaleString()}</p>
                                                                </div>
                                                            </div>
                                                            <div className="pt-3 border-t border-slate-50 flex items-center justify-between text-left text-slate-900">
                                                                <span className="text-[10px] font-bold text-slate-400 uppercase">Price ID</span>
                                                                <code className="text-[10px] font-mono text-blue-500 bg-blue-50 px-2 py-0.5 rounded-lg">{v.price?.id || v.id || 'N/A'}</code>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            ) : (
                                                <div className="p-6 bg-white rounded-2xl border border-slate-100 text-center text-left text-slate-900">
                                                    <p className="text-2xl font-black text-slate-900 text-center">฿{(selectedProduct.extractedPrice || 0).toLocaleString()}</p>
                                                    <p className="text-[10px] font-bold text-slate-400 uppercase mt-1 text-center text-slate-900">Base Price</p>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </ScrollArea>
                            )}
                        </div>
                    </div>
                    
                    <DialogFooter className="p-8 bg-slate-50 border-t flex justify-between items-center shrink-0 text-slate-900 text-left">
                        <div className="flex items-center gap-2 text-[10px] font-black text-slate-400 uppercase tracking-widest text-slate-900">
                            <Database className="h-4 w-4" /> 
                            {filteredProducts.length} local products managed
                        </div>
                        <Button variant="ghost" onClick={() => onOpenChange(false)} className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-11 px-8 hover:bg-white hover:shadow-md transition-all text-slate-900">Close Catalog</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Add/Edit Product Dialog */}
            <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
                <DialogContent className="max-w-md rounded-3xl p-0 border-none shadow-2xl overflow-hidden bg-white text-slate-900 text-left">
                    <DialogHeader className="p-8 pb-6 bg-slate-50 border-b text-left text-slate-900">
                        <DialogTitle className="text-xl font-black uppercase tracking-tight text-slate-900 text-left">{editingProduct ? 'Edit Product' : 'Add New Product'}</DialogTitle>
                        <DialogDescription className="text-slate-400 font-bold uppercase text-[10px] tracking-widest mt-1 text-left text-slate-900">Local Catalog Management</DialogDescription>
                    </DialogHeader>
                    <div className="p-8 space-y-6 text-left text-slate-900">
                        <div className="space-y-2 text-left text-slate-900">
                            <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1 text-left">Product Name</Label>
                            <Input value={formName} onChange={(e) => setFormName(e.target.value)} placeholder="Enter product name..." className="h-12 rounded-xl bg-slate-50 border-none font-bold text-slate-900" />
                        </div>
                        <div className="space-y-2 text-left text-slate-900">
                            <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1 text-left">Description</Label>
                            <Textarea value={formDescription} onChange={(e) => setFormDescription(e.target.value)} placeholder="Product details..." className="min-h-[120px] rounded-2xl bg-slate-50 border-none text-slate-900" />
                        </div>
                        <div className="space-y-2 text-left text-slate-900">
                            <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1 text-left">Price (฿)</Label>
                            <Input type="number" value={formPrice} onChange={(e) => setFormPrice(e.target.value)} placeholder="0.00" className="h-12 rounded-xl bg-slate-50 border-none font-black text-lg text-primary text-slate-900" />
                        </div>
                    </div>
                    <DialogFooter className="p-6 bg-slate-50 border-t gap-2 flex justify-end text-slate-900 text-left">
                        <Button variant="ghost" onClick={() => setIsFormOpen(false)} className="rounded-xl font-bold uppercase text-[10px] tracking-widest h-11 text-slate-900">Cancel</Button>
                        <Button onClick={handleSaveProduct} disabled={isSaving || !formName.trim()} className="rounded-xl font-black uppercase text-[10px] tracking-widest bg-primary hover:bg-primary/90 text-white shadow-lg h-11 px-8 border-none text-white">{isSaving ? <Loader2 className="animate-spin mr-2" size={14}/> : <Save className="mr-2" size={14}/>}{editingProduct ? 'Update Locally' : 'Save Locally'}</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* JSON Viewer Dialog */}
            <Dialog open={isJsonOpen} onOpenChange={setIsJsonOpen}>
                <DialogContent className="max-w-3xl bg-slate-900 text-white rounded-3xl border-none shadow-2xl p-0 overflow-hidden text-left">
                    <DialogHeader className="p-8 border-b border-white/10 text-left text-slate-900">
                        <div className="flex items-center justify-between text-left text-slate-900">
                            <div className="text-left text-slate-900">
                                <DialogTitle className="text-lg font-black uppercase text-primary tracking-tight text-left">Raw Product Data</DialogTitle>
                                <DialogDescription className="text-slate-400 font-bold text-xs uppercase tracking-widest mt-1 text-left text-slate-400">Technical Data Payload for: {selectedProductForJson?.name}</DialogDescription>
                            </div>
                            <Button variant="ghost" size="icon" onClick={() => setIsJsonOpen(false)} className="text-slate-400 hover:text-white rounded-full text-slate-900"><X size={20} /></Button>
                        </div>
                    </DialogHeader>
                    <div className="p-8 text-left text-slate-900">
                        <div className="bg-black/30 rounded-2xl p-6 border border-white/5 shadow-inner text-left text-slate-900">
                            <ScrollArea className="h-[50vh] text-left text-slate-900">
                                <pre className="text-[11px] font-mono text-emerald-400 leading-relaxed text-left text-slate-900">{JSON.stringify(selectedProductForJson, null, 2)}</pre>
                            </ScrollArea>
                        </div>
                    </div>
                    <DialogFooter className="p-6 border-t border-white/10 bg-black/20 text-left text-slate-900">
                        <Button variant="ghost" onClick={() => setIsJsonOpen(false)} className="text-white hover:bg-white/10 font-bold uppercase text-[10px] tracking-widest h-10 px-6 text-slate-900">Close Viewer</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </React.Fragment>
    );
}

const TH = ({ children, className }: { children: React.ReactNode; className?: string }) => (<th className={cn('py-6 px-4 text-left whitespace-nowrap text-[10px] font-black text-slate-400 uppercase tracking-widest bg-slate-50 sticky top-0 z-20', className)}>{children}</th>);
