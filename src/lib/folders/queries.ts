import { queryOptions } from "@tanstack/react-query";
import { getFolderPath, getFolderStats, getFolders } from "./functions";

export const foldersQueryOptions = (parentId?: string | null) =>
	queryOptions({
		queryKey: ["folders", parentId ?? "root"],
		queryFn: ({ signal }) => getFolders({ data: { parentId }, signal }),
		staleTime: 1000 * 60 * 5,
	});

export const folderPathQueryOptions = (id: string) =>
	queryOptions({
		queryKey: ["folderPath", id],
		queryFn: ({ signal }) => getFolderPath({ data: { id }, signal }),
		staleTime: 1000 * 60 * 5,
	});

export const folderStatsQueryOptions = (folderId: string) =>
	queryOptions({
		queryKey: ["folderStats", folderId],
		queryFn: ({ signal }) => getFolderStats({ data: { id: folderId }, signal }),
		staleTime: 1000 * 60 * 2,
	});
