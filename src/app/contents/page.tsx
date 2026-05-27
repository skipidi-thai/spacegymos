
'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Folder,
  Image as ImageIcon,
  Video,
  File as FileIcon,
  Upload,
  Plus,
  MoreVertical,
  Trash2,
  ChevronRight,
  Loader2,
  X,
  FileText,
  FolderPlus,
} from 'lucide-react';
import { useFirestore, useUser, useCollection, useMemoFirebase } from '@/firebase';
import {
  collection,
  query,
  where,
  orderBy,
  addDoc,
  serverTimestamp,
  deleteDoc,
  doc,
  getDocs,
  writeBatch,
  or,
  and,
} from 'firebase/firestore';
import {
  getStorage,
  ref as storageRef,
  uploadBytesResumable,
  getDownloadURL,
  deleteObject,
} from 'firebase/storage';
import { useToast } from '@/hooks/use-toast';
import type { ContentItem } from '@/lib/types';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import Image from 'next/image';
import { cn } from '@/lib/utils';

// Helper to format bytes
const formatBytes = (bytes: number, decimals = 2) => {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
};

export default function ContentsPage() {
  const { user } = useUser();
  const firestore = useFirestore();
  const storage = getStorage();
  const { toast } = useToast();

  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [path, setPath] = useState<{ id: string | null; name: string }[]>([
    { id: null, name: 'Home' },
  ]);

  const [isCreateFolderOpen, setIsCreateFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  const [uploadingFiles, setUploadingFiles] = useState<
    { file: File; progress: number; error?: string }[]
  >([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [itemToDelete, setItemToDelete] = useState<ContentItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const contentQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(
      collection(firestore, 'contents'),
      and(
        where('parentId', '==', currentFolderId),
        or(
          where('ownerId', '==', user.uid),
          where('sharedWith', 'array-contains', user.uid)
        )
      ),
      orderBy('type', 'asc'), // Folders first
      orderBy('name', 'asc')
    );
  }, [firestore, user, currentFolderId]);

  const { data: items, isLoading } = useCollection<ContentItem>(contentQuery);

  const handleCreateFolder = async () => {
    if (!firestore || !user || !newFolderName.trim()) return;
    try {
      await addDoc(collection(firestore, 'contents'), {
        name: newFolderName.trim(),
        type: 'folder',
        parentId: currentFolderId,
        ownerId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        sharedWith: [],
      });
      toast({ title: 'Folder Created', description: `"${newFolderName.trim()}" has been created.` });
      setNewFolderName('');
      setIsCreateFolderOpen(false);
    } catch (error: any) {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    }
  };

  const handleFileUpload = (files: FileList) => {
    if (!files.length || !user) return;
    const newUploads = Array.from(files).map((file) => ({ file, progress: 0 }));
    setUploadingFiles((prev) => [...prev, ...newUploads]);

    newUploads.forEach(({ file }) => {
      const filePath = `${user.uid}/${currentFolderId || 'root'}/${Date.now()}-${file.name}`;
      const fileStorageRef = storageRef(storage, filePath);
      const uploadTask = uploadBytesResumable(fileStorageRef, file);

      uploadTask.on(
        'state_changed',
        (snapshot) => {
          const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
          setUploadingFiles((prev) =>
            prev.map((up) =>
              up.file === file ? { ...up, progress } : up
            )
          );
        },
        (error) => {
          console.error('Upload Error:', error);
          setUploadingFiles((prev) =>
            prev.map((up) =>
              up.file === file ? { ...up, error: error.message } : up
            )
          );
        },
        async () => {
          const downloadUrl = await getDownloadURL(uploadTask.snapshot.ref);
          await addDoc(collection(firestore, 'contents'), {
            name: file.name,
            type: file.type,
            size: file.size,
            parentId: currentFolderId,
            ownerId: user.uid,
            storagePath: filePath,
            downloadUrl,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            sharedWith: [],
          });
          // Remove from uploading list on success
          setUploadingFiles((prev) => prev.filter((up) => up.file !== file));
        }
      );
    });
  };
  
  const deleteFolderRecursive = async (folderId: string) => {
    if (!firestore) return;
    const q = query(collection(firestore, 'contents'), where('parentId', '==', folderId));
    const querySnapshot = await getDocs(q);
    
    // Recursively delete all items within this folder
    const deletePromises = querySnapshot.docs.map(doc => {
      const item = { id: doc.id, ...doc.data() } as ContentItem;
      if (item.type === 'folder') {
        return deleteFolderRecursive(item.id);
      } else {
        return deleteItem(item, true); // Delete file without confirmation
      }
    });
    
    await Promise.all(deletePromises);
    
    // Finally, delete the folder itself
    await deleteDoc(doc(firestore, 'contents', folderId));
  };


  const deleteItem = async (item: ContentItem | null, skipConfirm = false) => {
    if (!item || !firestore) return;
    if (!skipConfirm) {
        setItemToDelete(item);
        return;
    }

    setIsDeleting(true);
    try {
        if (item.type === 'folder') {
            await deleteFolderRecursive(item.id);
        } else {
            // It's a file, delete from Storage
            if (item.storagePath) {
                const fileRef = storageRef(storage, item.storagePath);
                await deleteObject(fileRef);
            }
            // Delete from Firestore
            await deleteDoc(doc(firestore, 'contents', item.id));
        }
        toast({ title: 'Success', description: `"${item.name}" has been deleted.` });
    } catch (error: any) {
        console.error("Delete Error:", error);
        toast({ title: 'Error', description: `Failed to delete: ${error.message}`, variant: 'destructive' });
    } finally {
        setItemToDelete(null);
        setIsDeleting(false);
    }
  };

  const navigateToFolder = (folderId: string | null, folderName: string) => {
    setCurrentFolderId(folderId);
    if (folderId === null) {
      setPath([{ id: null, name: 'Home' }]);
    } else {
      const existingIndex = path.findIndex(p => p.id === folderId);
      if (existingIndex !== -1) {
        setPath(path.slice(0, existingIndex + 1));
      } else {
        setPath([...path, { id: folderId, name: folderName }]);
      }
    }
  };
  
  const getItemIcon = (type: string) => {
    if (type === 'folder') return <Folder className="w-12 h-12 text-amber-500" />;
    if (type.startsWith('image/')) return <ImageIcon className="w-12 h-12 text-blue-500" />;
    if (type.startsWith('video/')) return <Video className="w-12 h-12 text-red-500" />;
    return <FileIcon className="w-12 h-12 text-gray-500" />;
  };

  return (
    <div className="p-4 sm:p-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 mb-6">
        {/* Breadcrumbs */}
        <div className="flex items-center text-sm sm:text-base text-muted-foreground overflow-x-auto">
          {path.map((p, index) => (
            <React.Fragment key={p.id || 'home'}>
              <button
                onClick={() => navigateToFolder(p.id, p.name)}
                className="hover:text-primary whitespace-nowrap p-1 rounded-md"
              >
                {p.name}
              </button>
              {index < path.length - 1 && (
                <ChevronRight className="h-4 w-4 mx-1 flex-shrink-0" />
              )}
            </React.Fragment>
          ))}
        </div>
        
        {/* Actions */}
        <div className="flex items-center gap-2">
           <input
            type="file"
            multiple
            ref={fileInputRef}
            className="hidden"
            onChange={(e) => e.target.files && handleFileUpload(e.target.files)}
          />
          <Button onClick={() => fileInputRef.current?.click()}>
            <Upload className="mr-2 h-4 w-4" /> Upload
          </Button>
          <Button variant="outline" onClick={() => setIsCreateFolderOpen(true)}>
             <FolderPlus className="mr-2 h-4 w-4" /> Create Folder
          </Button>
        </div>
      </div>

      {/* Grid View */}
      {isLoading ? (
        <div className="flex justify-center items-center h-64">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : items && items.length > 0 ? (
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 gap-4">
          {items.map((item) => (
            <div
              key={item.id}
              onDoubleClick={() => {
                if (item.type === 'folder') {
                  navigateToFolder(item.id, item.name);
                }
              }}
              className="group relative flex flex-col items-center justify-center p-4 bg-card rounded-lg border hover:shadow-md hover:border-primary transition-all cursor-pointer aspect-square text-center"
            >
              {item.type.startsWith('image/') && item.downloadUrl ? (
                <Image src={item.downloadUrl} alt={item.name} fill className="object-cover rounded-md" />
              ) : (
                <div className="mb-2">{getItemIcon(item.type)}</div>
              )}
              <p className="w-full text-xs font-medium truncate mt-2 z-10 bg-black/10 backdrop-blur-sm p-1 rounded-md text-white">
                {item.name}
              </p>
              <div className="absolute top-1 right-1 z-20">
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-6 w-6 opacity-0 group-hover:opacity-100">
                           <MoreVertical className="h-4 w-4" />
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent>
                        <DropdownMenuItem onSelect={() => deleteItem(item)}>
                            <Trash2 className="mr-2 h-4 w-4 text-destructive" />
                            <span className="text-destructive">Delete</span>
                        </DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="text-center py-20 text-muted-foreground bg-card rounded-lg border-2 border-dashed">
          <Folder className="mx-auto h-12 w-12" />
          <p className="mt-4 font-medium">This folder is empty</p>
          <p className="text-sm">Upload files or create a new folder to get started.</p>
        </div>
      )}
      
       {/* Uploading Files UI */}
      {uploadingFiles.length > 0 && (
        <div className="fixed bottom-4 right-4 w-80 bg-card border rounded-lg shadow-lg z-50 p-4 space-y-4">
          <h4 className="font-semibold">Uploading {uploadingFiles.length} file(s)</h4>
          {uploadingFiles.map(({ file, progress, error }) => (
            <div key={file.name}>
              <div className="flex justify-between items-center text-sm">
                <p className="truncate pr-2">{file.name}</p>
                <p className="font-mono">{Math.round(progress)}%</p>
              </div>
              <Progress value={progress} className="h-2 mt-1" />
              {error && <p className="text-xs text-destructive mt-1">{error}</p>}
            </div>
          ))}
        </div>
      )}

      {/* Create Folder Dialog */}
      <Dialog open={isCreateFolderOpen} onOpenChange={setIsCreateFolderOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create New Folder</DialogTitle>
          </DialogHeader>
          <div className="py-4">
            <Input
              placeholder="Folder name"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleCreateFolder()}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsCreateFolderOpen(false)}>Cancel</Button>
            <Button onClick={handleCreateFolder} disabled={!newFolderName.trim()}>Create</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      
      {/* Delete Confirmation Dialog */}
       <AlertDialog open={!!itemToDelete} onOpenChange={(open) => !open && setItemToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. This will permanently delete "{itemToDelete?.name}". 
              {itemToDelete?.type === 'folder' && ' All contents inside this folder will also be deleted.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleteItem(itemToDelete, true)} disabled={isDeleting} className="bg-destructive hover:bg-destructive/80">
              {isDeleting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
