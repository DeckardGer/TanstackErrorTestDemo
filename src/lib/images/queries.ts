import { queryOptions } from "@tanstack/react-query";
import { getFolderImages } from "./functions";

export const folderImagesQueryOptions = (folderId: string) =>
	queryOptions({
		queryKey: ["folderImages", folderId],
		queryFn: ({ signal }) => getFolderImages({ data: { folderId }, signal }),
		staleTime: 1000 * 60 * 2,
	});
