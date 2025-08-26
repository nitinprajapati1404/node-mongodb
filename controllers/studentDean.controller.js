const async = require('async');
const bcrypt = require('bcrypt');           
const jwt = require('jsonwebtoken');
const moment = require('moment');
const User = require('./../models/User'); // Import the User model
const studentDeanSchema = require('./../schema/studentdean.json');
const Sessions = require('../models/Sessions');
// NOTE :: NEED to think of password key not to send    
// & Req-Res sanitize

/**
 * @description : pre Requisite ::: This function will create student/dean and their univesity id will be it's own email
 * @param {*} req email ,password,role,universityId
 * @param {*} res :json with universityId 
 * @returns 
 */
const create = async (req, res) => {
    try {
        const newUser = new User({
            email: req.body.email,
            password: req.body.password,
            role: req.body.role,
            universityId: req.body.email,
            first_name: req.body.first_name,
            last_name: req.body.last_name
        });
        const userCreated = await newUser.save();
        // Omit password from the response
        userCreated.password = undefined;
        return res.status(201).json({ status: true, message: "User Created Successfully", data: userCreated });
    } catch (error) {
        // Handle validation errors and other issues
        if (error.name === 'ValidationError') {
            return res.status(400).json({ status: false, message: error.message, error: error });
        }
        if (error.code === 11000) {
            return res.status(409).json({ status: false, message: "Email or University ID already exists.", error: error });
        }
        return res.status(500).json({ status: false, message: "Something went wrong!", error: error.message });
    }
}

/**
 * @description : STEP 1 :  A student A enters his university ID number and pswd and gets a unique token(pick a code generated uuid for now) back which is used in authentication in all further APIs for this user - sent as bearer token in the headers.
 * Used for authenticate student/dean
 * STEP 4 : Dean logins in with his university ID and pswd (similar to 1 above). Yes Dean too gets his own token.
 * @param {*} req universityId & password
 * @param {*} res : json with user info and token which will be used in next APis
 * @returns 
 */
const login = async (req, res) => {
    try {
        const user = await User.findOne({ universityId: req.body.universityId }).select('+password');
        if (!user) {
            return res.status(404).json({ status: false, message: "User not found" });
        }

        const isMatch = await bcrypt.compare(req.body.password, user.password);
        if (!isMatch) {
            return res.status(401).json({ status: false, message: "Invalid credentials" });
        }

        const tokenObj = {
            _id: user._id,
            universityId: user.universityId,
            role: user.role,
        };

        const token = jwt.sign(JSON.stringify(tokenObj), process.env.jwtsecretkey);

        // Omit password from the response
        user.password = undefined;

        return res.json({
            status: true,
            message: "User logged in successfully",
            data: user,
            token: token
        });

    } catch (error) {
        return res.status(500).json({ status: false, message: "Something went wrong!", error: error.message });
    }
}

/***
 * @description : STEP 2 : This Function will check Availibility of sessions
 * @param {*} req dean_id : id of dean
 */
const chekckAvilableSessions = async (req, res) => {
    try {
        const currentDate = moment();
        const deansAvailableSessions = await Sessions.find({
            dean_id: req.query.dean_id,
            start_time: { $gt: currentDate },
            student_id: { $exists: false }
        });
        return res.json({
            status: true,
            data: deansAvailableSessions,
            message: "Available sessions of Dean"
        });
    } catch (error) {
        return res.status(500).json({
            status: false,
            message: "No Available Sessions",
            error: error.message
        });
    }
}

/**
 * @description : Step 3 : A picks one of the above slots and books. 
 * @param {*} req session_id : id of available which has came in previous API
 * Here User id will be taken from session
 */

const bookSlot = async (req, res) => {
    try {
        const updatedSession = await Sessions.findByIdAndUpdate(
            req.body.session_id,
            { "student_id": req.user._id },
            { new: true }
        );
        if (!updatedSession) {
            return res.status(404).json({ status: false, message: "Session not found" });
        }
        return res.json({ status: true, message: "Slot booked successfully", data: updatedSession });
    } catch (error) {
        return res.status(500).json({ status: false, message: "Failed to book slot", error: error.message });
    }
}
/**
 * STEP 4 is : Step 1 but for dean
 */
/**
 * @description : Step 5 : Dean sees a list of all pending sessions - student name, and slot details. Currently only A.
 */

const checkBookedSessionsofDean = async (req, res) => {
    try {
        const currentDate = moment();
        const result = await Sessions.find({
            dean_id: req.user._id,
            start_time: { $gt: currentDate },
            student_id: { $exists: true }
        }).populate('student_id', '_id universityId first_name last_name');
        return res.json({
            status: true,
            data: result,
            message: "Booked sessions"
        });
    } catch (error) {
        return res.status(500).json({
            status: false,
            message: "No booked sessions",
            error: error.message
        });
    }
}
/**
 * STEP 6 : Student B logs in, gets a list of free slots and books a slot.
 * is Combination of STEP 1 & Step 2 same as Student A
 */

/**
 * STEP 7 : Dean logs in back and sees a list of his pending sessions - both A and B.
 *  - Need to do step 4 & step 5 again
 */

/**
 * Step 8 : Dean logs in back after slot time booked by A and he can see only B in the list. (You can simulate this by manually changing the start slot time that A booked to a past time. Yes thts is a DB manual edit)
 * Here we can pass extra parameter of time which can handle this case!!
 */

/** Step 13 :  update manual date of Student A's Dean's Session */
const updateTimeManual = async (req, res) => {
    try {
        const { dean_id, student_id, start_time, end_time } = req.body;

        if (!moment(start_time).isValid() || !moment(end_time).isValid()) {
            return res.status(400).json({ status: false, message: "Invalid date format" });
        }

        const updatedSession = await Sessions.findOneAndUpdate(
            { dean_id: dean_id, student_id: student_id },
            { start_time: new Date(start_time), end_time: new Date(end_time) },
            { new: true }
        );

        if (!updatedSession) {
            return res.status(404).json({ status: false, message: "Session not found for the given dean and student" });
        }

        res.json({ status: true, message: "Session time updated successfully", data: updatedSession });
    } catch (error) {
        res.status(500).json({ status: false, message: "Failed to update session time", error: error.message });
    }
}

module.exports = {
    create,
    login,
    chekckAvilableSessions,
    bookSlot,
    checkBookedSessionsofDean,
    updateTimeManual  
}