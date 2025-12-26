import { createServerFn } from "@tanstack/react-start";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth/middleware";
import { db } from "@/lib/db";
import {
	folder,
	folderImage,
	image,
	shareLink,
	userShare,
} from "@/lib/db/schema";
import { FOLDER_COLORS, type FolderColor } from "@/lib/folders/constants";
import { deleteStorageObjects } from "@/lib/storage/functions";

const CreateFolderInput = z.object({
	name: z.string().min(1).max(255),
	color: z.enum(FOLDER_COLORS).default("indigo"),
	emoji: z.string().max(10).nullable().optional(),
	parentId: z.uuid().nullable().optional(),
});

const UpdateFolderInput = z.object({
	id: z.uuid(),
	name: z.string().min(1).max(255).optional(),
	color: z.enum(FOLDER_COLORS).default("indigo"),
	emoji: z.string().max(10).nullable().optional(),
});

const GetFoldersInput = z
	.object({
		parentId: z.uuid().nullable().optional(),
	})
	.optional();

const FolderIdInput = z.object({
	id: z.uuid(),
});

export type Folder = {
	id: string;
	name: string;
	color: FolderColor;
	emoji: string | null;
	createdAt: Date;
	updatedAt: Date;
	imageCount: number;
	isShared: boolean;
};

export const createFolder = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator(CreateFolderInput)
	.handler(async ({ data, context }) => {
		if (data.parentId) {
			const parent = await db.query.folder.findFirst({
				where: and(
					eq(folder.id, data.parentId),
					eq(folder.userId, context.user.id),
				),
			});

			if (!parent) throw new Error("Parent folder not found or access denied");
		}

		const newFolder = await db
			.insert(folder)
			.values({
				id: crypto.randomUUID(),
				name: data.name,
				color: data.color,
				emoji: data.emoji ?? null,
				parentId: data.parentId ?? null,
				userId: context.user.id,
			})
			.returning();

		return newFolder[0];
	});

export const getFolders = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.inputValidator(GetFoldersInput)
	.handler(async ({ data, context }) => {
		const parentCondition = data?.parentId
			? eq(folder.parentId, data.parentId)
			: isNull(folder.parentId);

		const folders = await db.query.folder.findMany({
			where: and(eq(folder.userId, context.user.id), parentCondition),
			orderBy: (folder, { asc }) => [asc(folder.name)],
		});

		const foldersWithStats: Folder[] = await Promise.all(
			folders.map(async (f) => {
				const imageCountResult = await db
					.select({ count: folderImage.imageId })
					.from(folderImage)
					.where(eq(folderImage.folderId, f.id));

				const imageCount = imageCountResult.length;

				const [shareLinkResult, userShareResult] = await Promise.all([
					db.query.shareLink.findFirst({
						where: eq(shareLink.folderId, f.id),
						columns: { id: true },
					}),
					db.query.userShare.findFirst({
						where: eq(userShare.folderId, f.id),
						columns: { folderId: true },
					}),
				]);

				const isShared = !!shareLinkResult || !!userShareResult;

				return {
					id: f.id,
					name: f.name,
					color: f.color,
					emoji: f.emoji,
					createdAt: f.createdAt,
					updatedAt: f.updatedAt,
					imageCount,
					isShared,
				};
			}),
		);

		return foldersWithStats;
	});

export const updateFolder = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator(UpdateFolderInput)
	.handler(async ({ data, context }) => {
		const { id, ...updates } = data;

		const result = await db
			.update(folder)
			.set(updates)
			.where(and(eq(folder.id, id), eq(folder.userId, context.user.id)))
			.returning();

		if (result.length === 0)
			throw new Error("Folder not found or access denied");

		return result[0];
	});

export const deleteFolder = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator(FolderIdInput)
	.handler(async ({ data, context }) => {
		const allFolderIds = await getDescendantIds(data.id, context.user.id);
		allFolderIds.push(data.id);

		const affectedImages = await db.query.folderImage.findMany({
			where: inArray(folderImage.folderId, allFolderIds),
			columns: { imageId: true },
		});
		const imageIds = [...new Set(affectedImages.map((fi) => fi.imageId))];

		await db
			.delete(folder)
			.where(and(eq(folder.id, data.id), eq(folder.userId, context.user.id)));

		if (imageIds.length > 0) {
			const remainingLinks = await db.query.folderImage.findMany({
				where: inArray(folderImage.imageId, imageIds),
				columns: { imageId: true },
			});

			const stillLinkedIds = new Set(remainingLinks.map((r) => r.imageId));
			const orphanedIds = imageIds.filter((id) => !stillLinkedIds.has(id));

			if (orphanedIds.length > 0) {
				const orphanedImages = await db.query.image.findMany({
					where: inArray(image.id, orphanedIds),
					columns: { id: true, storageKey: true },
				});

				await db.delete(image).where(inArray(image.id, orphanedIds));

				await deleteStorageObjects(orphanedImages.map((i) => i.storageKey));
			}
		}

		return { success: true };
	});

async function getDescendantIds(
	folderId: string,
	userId: string,
): Promise<string[]> {
	const descendants: string[] = [];
	const queue = [folderId];

	while (queue.length > 0) {
		const currentId = queue.shift();
		if (!currentId) continue;

		const children = await db.query.folder.findMany({
			where: and(eq(folder.parentId, currentId), eq(folder.userId, userId)),
			columns: { id: true },
		});

		for (const child of children) {
			descendants.push(child.id);
			queue.push(child.id);
		}
	}

	return descendants;
}

export const getFolderPath = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.inputValidator(FolderIdInput)
	.handler(async ({ data, context }) => {
		const path: Array<{ id: string; name: string }> = [];
		let currentId: string | null = data.id;

		while (currentId) {
			const f:
				| { id: string; name: string; parentId: string | null }
				| undefined = await db.query.folder.findFirst({
				where: and(
					eq(folder.id, currentId),
					eq(folder.userId, context.user.id),
				),
				columns: { id: true, name: true, parentId: true },
			});

			if (!f) break;

			path.unshift({ id: f.id, name: f.name });
			currentId = f.parentId;
		}

		return path;
	});

export type FolderStats = {
	nestedFolderCount: number;
	imageCount: number;
};

export const getFolderStats = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.inputValidator(FolderIdInput)
	.handler(async ({ data, context }): Promise<FolderStats> => {
		// Verify folder belongs to user
		const f = await db.query.folder.findFirst({
			where: and(eq(folder.id, data.id), eq(folder.userId, context.user.id)),
		});
		if (!f) throw new Error("Folder not found or access denied");

		// Get all descendant folder IDs
		const descendantIds = await getDescendantIds(data.id, context.user.id);
		const allFolderIds = [data.id, ...descendantIds];

		// Count images across all folders
		const imageResults = await db
			.select({ imageId: folderImage.imageId })
			.from(folderImage)
			.where(inArray(folderImage.folderId, allFolderIds));

		// Use Set to count unique images (an image might be in multiple folders)
		const uniqueImageIds = new Set(imageResults.map((r) => r.imageId));

		return {
			nestedFolderCount: descendantIds.length,
			imageCount: uniqueImageIds.size,
		};
	});
