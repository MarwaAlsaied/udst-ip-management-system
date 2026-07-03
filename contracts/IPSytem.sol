// SPDX-License-Identifier: MIT
pragma solidity ^0.8.21;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/Base64.sol";
import "@openzeppelin/contracts/utils/Strings.sol";

contract IPSystem is ERC721, AccessControl {
    using Strings for uint256;

    bytes32 public constant IP_DEPARTMENT_ROLE = keccak256("IP_DEPARTMENT_ROLE");

    uint256 private nextSubmissionId = 1;
    uint256 private nextTokenId = 1;

    struct IPRecord {
        uint256 submissionId;
        string title;
        string description;
        string mongoId;
        string inventorName;
        string inventorUniversityId;
        address recordedBy;
        uint256 recordedAt;
        bool exists;
        bool nftMinted;
    }

    mapping(uint256 => IPRecord) private records;
    mapping(string => uint256) private mongoIdToSubmissionId;
    mapping(uint256 => uint256) private submissionToToken;
    uint256[] private allSubmissionIds;

    event IPRecorded(uint256 indexed submissionId, string mongoId, string title, address indexed recordedBy);
    event NFTMinted(uint256 indexed submissionId, uint256 indexed tokenId, address indexed mintedTo);

    constructor() ERC721("UDSTIPNFT", "UIP") {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(IP_DEPARTMENT_ROLE, msg.sender);
    }

    function recordApprovedIP(
        string memory _title,
        string memory _description,
        string memory _mongoId,
        string memory _inventorName,
        string memory _inventorUniversityId
    ) external onlyRole(IP_DEPARTMENT_ROLE) {
        require(bytes(_title).length > 0, "Title is required");
        require(bytes(_mongoId).length > 0, "Mongo ID is required");
        require(mongoIdToSubmissionId[_mongoId] == 0, "Already recorded");

        uint256 submissionId = nextSubmissionId;
        nextSubmissionId++;

        records[submissionId] = IPRecord({
            submissionId: submissionId,
            title: _title,
            description: _description,
            mongoId: _mongoId,
            inventorName: _inventorName,
            inventorUniversityId: _inventorUniversityId,
            recordedBy: msg.sender,
            recordedAt: block.timestamp,
            exists: true,
            nftMinted: false
        });

        mongoIdToSubmissionId[_mongoId] = submissionId;
        allSubmissionIds.push(submissionId);

        emit IPRecorded(submissionId, _mongoId, _title, msg.sender);
    }

    function mintCertificate(uint256 _submissionId) external onlyRole(IP_DEPARTMENT_ROLE) {
        require(records[_submissionId].exists, "Submission not found");
        require(!records[_submissionId].nftMinted, "NFT already minted");

        uint256 tokenId = nextTokenId;
        nextTokenId++;

        records[_submissionId].nftMinted = true;
        submissionToToken[_submissionId] = tokenId;

        _safeMint(msg.sender, tokenId);

        emit NFTMinted(_submissionId, tokenId, msg.sender);
    }

    function grantIPDepartmentRole(address account) external onlyRole(DEFAULT_ADMIN_ROLE) {
        grantRole(IP_DEPARTMENT_ROLE, account);
    }

    function getIPDetails(uint256 _submissionId) external view returns (IPRecord memory) {
        require(records[_submissionId].exists, "Submission not found");
        return records[_submissionId];
    }

    function getAllSubmissions() external view returns (uint256[] memory) {
        return allSubmissionIds;
    }

    function getSubmissionIdByMongoId(string memory _mongoId) external view returns (uint256) {
        return mongoIdToSubmissionId[_mongoId];
    }

    function getTokenIdBySubmissionId(uint256 _submissionId) external view returns (uint256) {
        return submissionToToken[_submissionId];
    }

    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        _requireOwned(tokenId);

        uint256 submissionId = 0;

        for (uint256 i = 0; i < allSubmissionIds.length; i++) {
            if (submissionToToken[allSubmissionIds[i]] == tokenId) {
                submissionId = allSubmissionIds[i];
                break;
            }
        }

        require(submissionId != 0, "Linked submission not found");

        IPRecord memory record = records[submissionId];

        string memory json = Base64.encode(
            bytes(
                string(
                    abi.encodePacked(
                        '{"name":"UDST IP Certificate #',
                        tokenId.toString(),
                        '",',
                        '"description":"Official UDST IP certificate minted after approval and blockchain recording.",',
                        '"attributes":[',
                            '{"trait_type":"Title","value":"', record.title, '"},',
                            '{"trait_type":"Inventor Name","value":"', record.inventorName, '"},',
                            '{"trait_type":"University ID","value":"', record.inventorUniversityId, '"},',
                            '{"trait_type":"MongoDB ID","value":"', record.mongoId, '"}',
                        ']}'
                    )
                )
            )
        );

        return string(abi.encodePacked("data:application/json;base64,", json));
    }

    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC721, AccessControl)
        returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }
}
