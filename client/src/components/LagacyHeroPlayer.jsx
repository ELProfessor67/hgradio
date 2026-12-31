
import { useRef } from 'react'
import { HiSpeakerWave, HiSpeakerXMark } from 'react-icons/hi2'
import { useState, useEffect } from 'react';

import Dialog from '@/components/Dialog';
import NewDialog from '@/components/NewDialog';
import ChatBox from '@/components/ChatBox';
import Message from '@/components/Message';
import { MdCall } from "react-icons/md";
import CallComponents from '@/components/CallComponents';
import { FaUser } from "react-icons/fa";
import { FaLocationDot } from "react-icons/fa6";
import { REACT_PUBLIC_RADIO_URL, REACT_PUBLIC_SOCKET_URL } from '@/constants';
import { IoPlayOutline } from "react-icons/io5";
import { IoPauseOutline } from "react-icons/io5";
import { IoChatboxEllipsesOutline } from "react-icons/io5";
import { useRadio } from '@/context/RadioContext';
import LiveBufferBar from '@/components/LiveBufferBar';
import SignalMeter from '@/components/SignalMeter';




function convertUTCToLocal(utcTime, utcDate = new Date()) {
	// Split the UTC time into hours and minutes
	if (!utcTime) return
	const [utcHours, utcMinutes] = utcTime.split(':').map(Number);

	// Create a Date object using the provided UTC time and date
	const utcDateTime = new Date(Date.UTC(utcDate.getUTCFullYear(), utcDate.getUTCMonth(), utcDate.getUTCDate(), utcHours, utcMinutes));

	// Get the local time equivalent
	const localDateTime = new Date(utcDateTime);

	// Extract the local hours and minutes
	const localHours = localDateTime.getHours();
	const localMinutes = localDateTime.getMinutes();

	// Format the local time as a string in HH:MM format
	const localTime = `${String(localHours).padStart(2, '0')}:${String(localMinutes).padStart(2, '0')}`;

	return localTime;
}

function toTitleCase(str) {
	return str.replace(
		/\w\S*/g,
		function (txt) {
			return txt.charAt(0).toUpperCase() + txt.substr(1).toLowerCase();
		}
	);
}


const Timer = ({ timerStart }) => {
	const [straimgTime, setStraimgTime] = useState('00:00:00');
	const interValref = useRef();
	const [second, setSecond] = useState(0);


	const startTime = () => {
		interValref.current = setInterval(() => {
			setSecond(prev => prev + 1);
		}, 1000);

	}

	useEffect(() => {
		let hour = Math.floor(second / 3600);
		let min = Math.floor((second % 3600) / 60);
		let sec = Math.floor((second % 3600) % 60);

		// console.log(second)

		if (hour < 10) hour = `0${hour}`;
		if (min < 10) min = `0${min}`;
		if (sec < 10) sec = `0${sec}`;

		// console.log(`${hour}:${min}:${sec}`)
		setStraimgTime(`${hour}:${min}:${sec}`);
	}, [second]);

	const stopTime = () => {
		clearInterval(interValref.current);
	}

	useEffect(() => {
		console.log(timerStart);
		if (timerStart) {
			startTime();
		} else {
			stopTime();
		}
	}, [timerStart])
	return <span>{straimgTime}</span>
}

// const query = new URLSearchParams(window.location.search);
// const params = {
//   streamId: query.get("id")
// }



export default function App() {
	const {
		user, setUser,
		schediles, setSchedules,
		songs, setSongs,
		isPlay, setIsPlay,
		message, setMessage,
		name, setName,
		location, setLocation,
		gedetailOpen, setGetDetailsOpne,
		callOpen, setCallOpen,
		permissionReset, setPermissionReset,
		callStatus, setCallStatus,
		volume, setVolume,
		record, setRecord,
		chatOpen, setChatOpen,
		scheduleOpen, setScheduleOpen,
		djs, setDjs,
		nextDJ, setNextDJ,
		audioRef,
		mediaRecorder,
		recordedChunks,
		downloadLink,
		owner,
		schedulePlaying,
		IsTonePlayingMessage,
		roomActive,
		handleRequestSong,
		isLive,
		autodj,
		messageList,
		handleSendMessage,
		callAdmin,
		cutCall,
		nextSong,
		currentSong,
		disabledPlatBtn,
		rOpen, setROPen,
		handlePlay,
		handleRecord,
		handleCall,
		handleEnded
	} = useRadio()



	return (
		<>
			{/* {
				IsTonePlayingMessage &&
				<div className='absolute top-[50%] -translate-y-[50%] left-[50%] -translate-x-[50%] p-2 bg-black/40 rounded-md z-[100000000000000000000000]'>
					{IsTonePlayingMessage}
				</div>
			} */}

			{/* schedule  */}
			<NewDialog open={scheduleOpen} onClose={() => setScheduleOpen(false)}>
				<div className='h-full flex items-center justify-center flex-col gap-4'>
					<h1 className='text-black text-3xl'>Next DJ</h1>
					<h1 className='text-black/80 text-3xl'>{nextDJ?.name}</h1>
					<h1 className='text-black/80 text-3xl'>{convertUTCToLocal(nextDJ?.djStartTime)} to {convertUTCToLocal(nextDJ?.djEndTime)}</h1>
					<a href='#schedule' className='text-blue-500'>View All Schedule</a>
				</div>
			</NewDialog>



			{/* banner section start */}
			<section className="!pointer-events-auto  banner-section style-two" style={{ backgroundImage: "url('assets/images/bg/banner-bg3.jpg')" }}>
				<div className="container">
					<div class="row align-items-center justify-content-center">
						<div class="col-lg-8 text-center">
							<h2 class="banner-title style-two">Listen and Enjoy With FM.Land 92.0</h2>
						</div>
					</div>
				</div>





				<div className="banner-bottom-player bg-black/40" style={{ marginTop: '7.5rem' }}>
					<div className="px-3">
						<div className="row">
							<div className="col-lg-12">
								<div className="single-audio-player flex flex-col justify-center items-center lg:flex-row gap-2">
									<div className="flex flex-col justify-center items-center lg:flex-row gap-1">


										<div class="single-audio-thumb">
											{isLive ? <img src={currentSong.cover} alt='image' /> : <img src="assets/images/shows/player/3.jpg" alt="image" />}

										</div>
										<div className="single-audio-content-top flex flex-col justify-center items-center lg:block">
											{
												IsTonePlayingMessage ?
													<h4 className="title">{IsTonePlayingMessage}</h4>
													:
													// <h4 className="title">{schedulePlaying ? `“Live Schedule”` : !isLive ? `“Auto DJ”` : `“${owner?.name} Live”`}</h4>
													<h4 className="title !text-md whitespace-nowrap">“Hallelujah Gospel Choice Radio Station”</h4>

											}
											{/* <p className="audio-time whitespace-break-spaces text-center lg:text-left" style={{ fontSize: "12px", whiteSpace: 'break-spaces' }}>Current song : {currentSong?.title?.split('.')[0]}</p> */}


											{
												// always here, blank until a song loads, so the player doesn't grow when it does
												<p className="audio-time text-center lg:text-left" style={{ fontSize: "14px", whiteSpace: 'break-space' }}>

													{currentSong?.artist && currentSong?.album && currentSong.artist.toLowerCase() != 'unknown' ? <><span className="font-normal">Hosted By:</span> <span className="font-bold text-second text-nowrap">{schedulePlaying ? `“Live Schedule”` : !isLive ? `“Auto DJ”` : `“${owner?.name || "Hallelujah Gospel"}”`}</span> </> : ''}

													<br />

													{/* {currentSong?.album?.toLowerCase() != 'unknown' ? <><span className="font-normal">Album:</span> <span className="font-bold text-second text-nowrap">{currentSong?.album}</span></> : ''}

													<br />

													{currentSong?.artist?.toLowerCase() != 'unknown' ? <>
														<span className="font-normal">Artist:</span>
														<span className="font-bold text-second text-nowrap">{currentSong?.artist}</span> </> : ''} */}
												</p>
											}
											{/* <p className="audio-time text-center lg:text-left" style={{ fontSize: "12px", whiteSpace: 'break-spaces' }}>Next song : {nextSong?.title?.split('.')[0]}</p> */}
										</div>
									</div>
									<div class="single-audio-content">
										<div class="">
											<div class="audio-control flex items-center flex-row justify-center gap-[5rem]">
												<div className='flex gap-4 items-center'>
													<button className=" border-none outline-none text-white disabled:cursor-[not-allowed]  cursor-pointer disabled:opacity-25 mr-2" disabled={!isLive} title="Call" onClick={handleCall}><MdCall size={35} /></button>
													<button className="disabled:opacity-20 p-2 rounded-full border-none outline-none text-white" disabled={!roomActive || disabledPlatBtn} onClick={handlePlay}>
														{
															isPlay ? <IoPauseOutline size={35} /> : <IoPlayOutline size={35} />
														}
													</button>
													<button className=" text-xs border-none bg-none outline-none text-white disabled:cursor-[not-allowed]  cursor-pointer disabled:opacity-25 mr-2" disabled={!isLive} title="live chat" onClick={() => setChatOpen(true)}><IoChatboxEllipsesOutline size={35} /></button>
													<SignalMeter className="ml-2" />
												</div>
												{/* <div className="md:w-[50%] w-full flex items-center">
													<button className="text-gray-300 mr-3" onClick={() => volume === 0 ? setVolume(0.5) : setVolume(0)}>
														{
															volume === 0 ? <HiSpeakerXMark size={22} /> : <HiSpeakerWave size={22} />
														}
													</button>

													<input type="range" className="w-[90%]" min={0} max={1} step={0.1} value={volume} onChange={(e) => setVolume(e.target.value)} />
												</div> */}



											</div>

											<LiveBufferBar
												isLive={isLive}
												isPlay={isPlay}
												roomActive={roomActive}
												currentSong={currentSong}
											/>

										</div>

									</div>

									{/* Every song takes the same room: two lines for the title, one each for album and artist */}
									<div className="single-audio-content-top flex flex-col justify-center items-center max-w-[17rem] lg:block lg:w-[9.5rem] lg:shrink-0 xl:w-[15rem]">
										<h1 className="text-white text-2xl font-bold text-nowrap mb-2">Song Details: </h1>
										<p className="audio-time whitespace-break-spaces text-center lg:text-left" style={{ fontSize: "12px", whiteSpace: 'break-spaces' }}>
											<span className="line-clamp-2 min-h-[36px]" title={currentSong?.title?.split('.')[0]}>Current song : <span className="font-bold text-second">{currentSong?.title?.split('.')[0]}</span></span>
										</p>
										<p className="audio-time max-w-full truncate min-h-[28px] text-center lg:text-left" style={{ fontSize: "12px" }}>
											{currentSong?.album?.toLowerCase() != 'unknown' ? <><span className="font-normal">Album:</span> <span className="font-bold text-second text-nowrap">{currentSong?.album}</span></> : ''}
										</p>


										<p className="audio-time max-w-full truncate min-h-[28px] text-center lg:text-left" style={{ fontSize: "12px" }}>
											{currentSong?.artist?.toLowerCase() != 'unknown' ? <>
												<span className="font-normal">Artist:</span>
												<span className="font-bold text-second text-nowrap">{currentSong?.artist}</span> </> : ''}
										</p>
										{/* <p className="audio-time text-center lg:text-left whitespace-break-spaces" style={{ fontSize: "12px", whiteSpace: 'break-spaces' }}>Next song : <span className='font-bold text-second'>{nextSong?.title?.split('.')[0]}</span></p> */}
									</div>
								</div>
							</div>
						</div>
					</div>
				</div>

				<Dialog open={rOpen} onClose={() => setROPen(false)} name={name} setName={setName}>
					{
						songs && songs.map((data) => (
							<div className="flex justify-between items-center my-6">
								<div className="flex items-center gap-4">
									<img src={REACT_PUBLIC_SOCKET_URL + data.cover} width={200} height={200} alt="cover" className="h-[4rem] w-[4rem] object-conver rounded" />
									<h2 className="text-xl text-black">{data?.title}</h2>
								</div>

								<div className="mr-10">
									<button className="py-2 px-4 rounded-md text-white bg-indigo-500" title="request for this song" onClick={() => handleRequestSong(data)}>Request</button>
								</div>
							</div>
						))
					}
				</Dialog>


				{/* mannual  */}
				<Dialog open={permissionReset} onClose={() => setPermissionReset(false)}>
					<div className=''>
						<h2 className='text-center mb-8 text-2xl text-gray-700'>Reset Permission</h2>
						<ol className='text-lg flex text-gray-600 flex-col gap-3 list-decimal'>
							<li>1. Click On i button</li>
							<li><img src={`${REACT_PUBLIC_RADIO_URL}/images/1.png`} className='w-[20rem]' /></li>
							<li>2. Click on the reset permission</li>
							<li><img src={`${REACT_PUBLIC_RADIO_URL}/images/3.png`} className='w-[20rem]' /></li>

							<li>3. click on reload button"</li>
							<li><img src={`${REACT_PUBLIC_RADIO_URL}/images/3.png`} className='w-[20rem]' /></li>
						</ol>
					</div>
				</Dialog>






				<ChatBox open={chatOpen} onClose={() => setChatOpen(false)} name={name} setName={setName} message={message} setMessage={setMessage} handleSendMessage={handleSendMessage}>
					{
						messageList.map(data => <Message {...data} />)
					}
				</ChatBox>

				<CallComponents open={callOpen} onClose={() => setCallOpen(false)} name={name} setName={setName}>
					<div className='w-full h-full flex flex-col gap-5 justify-center items-center'>
						<h2 className='text-3xl text-gray-800'>{user?.name && toTitleCase(user?.name)}</h2>
						{
							callStatus == 'processing' &&
							<div className='flex items-center'>
								<h3 className='text-lg text-gray-500'>Calling</h3>
								<div class="loading flex gap-1 items-center ml-1">
									<div class="dot bg-gray-500 w-1 h-1 rounded-full"></div>
									<div class="dot bg-gray-500 w-1 h-1 rounded-full"></div>
									<div class="dot bg-gray-500 w-1 h-1 rounded-full"></div>
								</div>
							</div>
						}

						{
							callStatus == 'accepted' &&
							<h3 className='text-lg text-gray-500'><Timer timerStart={true} /></h3>

						}
						{
							callStatus == 'rejected' &&
							<h3 className='text-lg text-gray-500'>Call Rejected</h3>

						}
						{
							callStatus == 'complete' &&
							<h3 className='text-lg text-gray-500'>Call Complete</h3>

						}
						{
							callStatus == 'rejected' || callStatus == 'complete' ?
								<button className='p-2 text-green-600 rounded-full bg-gray-200' onClick={handleCall}><MdCall size={23} /></button>
								:
								<button className='p-2 text-red-600 rounded-full bg-gray-200' onClick={cutCall}><MdCall size={23} /></button>
						}
					</div>
				</CallComponents>


				<CallComponents open={gedetailOpen} onClose={() => setGetDetailsOpne(false)}>
					<div>
						<div className='input-group flex flex-col gap-1 mb-6'>
							<label for="password" className='text-black text-lg'>Name</label>
							<div className='flex items-center relative py-2 px-1 border-gray-400  border-2 hover:border-indigo-500 rounded-md'>
								<FaUser size={20} className='text-gray-400' />
								<input type='text' value={name} onChange={(e) => setName(e.target.value)} className='w-[95%] outline-none ml-1' placeholder='Enter your password' id='password' name='password' required />
							</div>
						</div>
						<div className='input-group flex flex-col gap-1 mb-6'>
							<label for="password" className='text-black text-lg'>Location</label>
							<div className='flex items-center relative py-2 px-1 border-gray-400  border-2 hover:border-indigo-500 rounded-md'>
								<FaLocationDot size={20} className='text-gray-400' />
								<input type='text' value={location} onChange={(e) => setLocation(e.target.value)} className='w-[95%] outline-none ml-1' placeholder='Enter your password' id='password' name='password' required />
							</div>
						</div>

						<div className='flex justify-center items-center'>
							<button type='submit' onClick={handleCall} className='py-2 px-4 rounded-md bg-indigo-500 text-white text-lg hover:bg-indigo-700 transition-al disabled:opacity-40' disabled={!name || !location}>Call Now</button>
						</div>
					</div>
				</CallComponents>
			</section>
		</>

	);
}