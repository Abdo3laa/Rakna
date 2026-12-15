import { Router, type Request, type Response } from "express";
import { USER_DATA_UPDATED } from "../../constants/constants.js";
import { getSocketServer } from "../../db&init/socket.js";
import { admin } from "../../services/firebaseAdmin.js";
import { prisma } from "../prsimaForRouters.js";

const router = Router();

/* ---------------- GET ALL USERS ---------------- */
// Admin Only
router.get("/", async (req: Request, res: Response): Promise<void> => {
  try {
    const users = await prisma.user.findMany();
    res.status(200).json({ success: true, data: users });
  } catch (error: any) {
    res.status(500).json({
      code: error.code || null,
      message: `Error while fetching users: ${error.message || "Unknown error"}`,
    });
  }
});


router.post('/create_user', async (req: Request, res: Response): Promise<void> => {

  let newFirebasedUser;

  try {

    const { email, password, name, phone, role, National_Id, licenseNumber, licenseExpiry, address } = req.body;
    const requiredFields: Record<string, any> = {
      email,
      password,
      name,
      role,
      National_Id,
      phone,
    };
    const missingFields = Object.entries(requiredFields)
      .filter(([_, value]) => !value)
      .map(([key]) => key);


    if (missingFields.length > 0) {
      res.status(400).json({
        message: "Missing required fields",
        missing: missingFields, // e.g. ["email", "National_Id"]
      });
      return;
    }

    let formattedPhone = phone ? String(phone).trim() : undefined;
    if (formattedPhone && !formattedPhone.startsWith('+')) {
      formattedPhone = `+20${formattedPhone.startsWith('0') ? formattedPhone.slice(1) : formattedPhone}`;
    }


    newFirebasedUser = await admin.auth().createUser({
      email: email,
      password: password,
      displayName: name,
      phoneNumber: formattedPhone || null,
    })

    const parsedDate = licenseExpiry ? new Date(licenseExpiry) : null;
    const isValidDate = parsedDate && !isNaN(parsedDate.getTime());

    if (!isValidDate) {
  // توقف العملية وترجع إيرور للـ Client (مثلاً HTTP 400)
      throw new Error("Invalid licenseExpiry date format. Please provide a valid date.");
}

    const newUser = await prisma.user.create({
      data: {
        email: email,
        uuid: newFirebasedUser.uid,
        name: name,
        phone: formattedPhone || phone,

        address: address || "",
        NationalID: National_Id,
        role: role,
        notificationAllowed: true,
        hasOutstandingDebt: false,
        licenseNumber: licenseNumber || null,
        licenseExpiry: parsedDate,

      }
    });

    res.status(201).json({
      success: true,
      message: "User created successfully in both Firebase and DB.",
      data: newUser,
    });

    return;


  } catch (error: any) {
    console.error("Error during user creation workflow:", error);

    if (newFirebasedUser && newFirebasedUser.uid) {
      try {
        await admin.auth().deleteUser(newFirebasedUser.uid);
        console.log(`Rollback successful: Deleted temporary Firebase user ${newFirebasedUser.uid}`);
      } catch (deleteError: any) {
        console.error("Failed to rollback Firebase user creation:", deleteError.message);
      }
    }

    if (error.code === "auth/email-already-exists") {
      res.status(409).json({ message: "This email is already registered in Firebase." });
    } else if (error.code === "auth/invalid-phone-number") {
      res.status(400).json({ message: "The phone number provided is invalid. Must follow standard international format (e.g., +2010...)." });
    } else {
      res.status(500).json({
        code: error.code || null,
        message: `Error while creating user: ${error.message || "Unknown error"}`,
      });
    }
  }
});

/* ---------------- DELETE USER ---------------- */
router.delete("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.params.id) {
    res.status(400).json({ message: "No id provided to delete" });
    return;
  }

  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    res.status(400).json({ message: "Invalid user ID" });
    return;
  }

  try {
    // 1️⃣ نجيب الـ User الأول عشان ناخد الـ uuid الخاص بالفايربيز
    const userToExtent = await prisma.user.findUnique({
      where: { id },
      select: { uuid: true },
    });

    if (!userToExtent) {
      res.status(404).json({ message: "User not found" });
      return;
    }

    // 2️⃣ حذف المستخدم من Firebase Auth أولاً
    if (userToExtent.uuid) {
      try {
        await admin.auth().deleteUser(userToExtent.uuid);
        console.log(`Successfully deleted Firebase user: ${userToExtent.uuid}`);
      } catch (firebaseError: any) {
        // لو الأكاونت مش موجود أصلاً في فايربيز كمل مسح في الـ DB وميتعطلش الـ flow
        if (firebaseError.code !== "auth/user-not-found") {
          console.error("Firebase deletion failed:", firebaseError);
          res.status(500).json({
            message: `Failed to delete user from Firebase: ${firebaseError.message}`,
          });
          return;
        }
      }
    }

    // 3️⃣ حذف المستخدم من Prisma DB
    // (لو مبرمج Cascade في السكيما للـ Vehicles، الـ Vehicles هتتمسح معاه تلقائياً هنا)
    const deletedUser = await prisma.user.delete({
      where: { id },
    });

    res.status(200).json({
      success: true,
      message: "User, their vehicles, and Firebase account deleted successfully. (Financial records preserved)",
      user: deletedUser,
    });

  } catch (error: any) {
    console.error("Error during user deletion workflow:", error);
    if (error.code === "P2025") {
      res.status(404).json({ message: "User not found" });
      return;
    }
    res.status(500).json({
      code: error.code || null,
      message: `Error while deleting the user: ${error.message || "Unknown error"}`,
    });
  }
});

/* ---------------- UPDATE USER ---------------- */
router.patch("/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.params.id) {
    res.status(400).json({ message: "No id provided to update" });
    return;
  }

  const user_id = parseInt(req.params.id, 10);
  if (isNaN(user_id)) {
    res.status(400).json({ message: "Invalid user ID" });
    return;
  }

  // Whitelist only fields an admin is allowed to update
  const { name, phone, email, address, role, notificationAllowed, hasOutstandingDebt, licenseExpiry, licenseNumber } = req.body;

  const updateData: Record<string, any> = {};
  if (name !== undefined) updateData.name = name;
  if (phone !== undefined) updateData.phone = phone;
  if (email !== undefined) updateData.email = email;
  if (address !== undefined) updateData.address = address;
  if (role !== undefined) updateData.role = role;
  if (notificationAllowed !== undefined) updateData.notificationAllowed = notificationAllowed;
  if (hasOutstandingDebt !== undefined) updateData.hasOutstandingDebt = hasOutstandingDebt;
  if (licenseExpiry !== undefined) updateData.licenseExpiry = new Date(licenseExpiry);
  if (licenseNumber !== undefined) updateData.licenseNumber = licenseNumber;

  if (Object.keys(updateData).length === 0) {
    res.status(400).json({ message: "No valid fields provided to update" });
    return;
  }

  try {
    const updatedUser = await prisma.user.update({
      where: { id: user_id },
      data: updateData,
    });

    // --- Notify user if any sensitive field changed ---
    const sensitiveFields = ["role", "hasOutstandingDebt", "notificationAllowed"];
    const hasSensitiveChange = sensitiveFields.some((field) => field in updateData);
    if (hasSensitiveChange) {
      try {
        const io = getSocketServer();
        io.to(`user_${user_id}`).emit(USER_DATA_UPDATED, {
          message: "Your account information has been updated by the admin.",
          updatedFields: Object.keys(updateData),
        });
      } catch (socketError: any) {
        console.error("Socket emit failed (user-updated):", socketError.message);
      }
    }

    res.status(200).json({ message: "User updated successfully", user: updatedUser });
  } catch (error: any) {
    if (error.code === "P2025") {
      res.status(404).json({ message: "User not found" });
      return;
    }
    res.status(500).json({
      code: error.code || null,
      message: `Error while updating the user: ${error.message || "Unknown error"}`,
    });
  }
});

export default router;